import "server-only";

import { and, eq, ilike, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { escapeLike, lockStaff } from "@/admin/service";
import type { Database } from "@/db/client";
import { authUsers, studentProfiles, students } from "@/db/schema";
import { ProjectError } from "@/projects/service";
import { availabilityStates, utcDate } from "./availability";
import { getOwnedLegacyProfile, lockProfileAccount } from "./legacy-ownership";

export const ownerLifecycleSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set-availability"), state: z.enum(availabilityStates) }).strict(),
  z.object({ action: z.enum(["reconfirm", "retire", "publish-imported", "unpublish-imported"]) }).strict(),
]);

export const staffLifecycleSchema = z.object({
  kind: z.enum(["legacy", "self-service"]),
  id: z.string().min(1).max(128),
  action: z.enum(["retire", "restore"]),
}).strict();

const uuid = z.uuid();

export async function changeOwnedLifecycle(db: Database, userId: string, command: z.infer<typeof ownerLifecycleSchema>) {
  await db.transaction(async tx => {
    await lockProfileAccount(tx, userId);
    const ownedLegacy = await getOwnedLegacyProfile(tx, userId);
    const [profile] = ownedLegacy
      ? await tx.select({
          id: students.id, availabilityState: students.availabilityState,
          retiredAt: students.retiredAt, publicationStatus: students.profileStatus,
        }).from(students).where(and(eq(students.id, ownedLegacy.id), isNull(students.mergedIntoId))).for("update")
      : await tx.select({
          id: studentProfiles.id, availabilityState: studentProfiles.availabilityState,
          retiredAt: studentProfiles.retiredAt, publicationStatus: studentProfiles.publicationStatus,
        }).from(studentProfiles).where(eq(studentProfiles.ownerUserId, userId)).for("update");
    if (!profile) throw new ProjectError("PROFILE_NOT_FOUND", 404, "Save a profile before changing its lifecycle.");
    if (profile.retiredAt) {
      if (command.action === "retire") return;
      throw new ProjectError("EDIT_CONFLICT", 409, "Staff must restore this retired portfolio before it can be made public.");
    }

    const now = new Date();
    if (command.action === "publish-imported" || command.action === "unpublish-imported") {
      if (!ownedLegacy) throw new ProjectError("VALIDATION_ERROR", 422, "Use the profile editor to change publication.");
      await tx.update(students).set({
        publicationManagedLocally: true,
        profileStatus: command.action === "publish-imported" ? "published" : "unpublished",
      }).where(eq(students.id, profile.id));
      return;
    }
    if (command.action === "retire") {
      const retirement = { retiredAt: now, retiredWithPublicCredit: profile.publicationStatus === "published" };
      if (ownedLegacy) {
        await tx.update(students).set({ profileStatus: "unpublished", publicationManagedLocally: true, ...retirement }).where(eq(students.id, profile.id));
      } else {
        await tx.update(studentProfiles).set({ publicationStatus: "unpublished", updatedAt: now, ...retirement })
          .where(eq(studentProfiles.id, profile.id));
      }
      return;
    }

    if (command.action === "reconfirm" && profile.availabilityState !== "active-talent") {
      throw new ProjectError("VALIDATION_ERROR", 422, "Select Active Talent before reconfirming availability.");
    }
    const availabilityState = command.action === "set-availability" ? command.state : profile.availabilityState;
    // Re-selecting Active Talent keeps the original date. Reconfirmation is explicit.
    if (command.action === "set-availability" && availabilityState === profile.availabilityState) return;
    const availability = {
      availabilityState,
      ...(command.action === "reconfirm" ? { availabilityLastConfirmed: utcDate(now) } : {}),
    };
    if (ownedLegacy) {
      await tx.update(students).set(availability).where(eq(students.id, profile.id));
    } else {
      await tx.update(studentProfiles).set({ ...availability, updatedAt: now }).where(eq(studentProfiles.id, profile.id));
    }
  });
}

export async function changeStaffLifecycle(db: Database, actor: string, command: z.infer<typeof staffLifecycleSchema>) {
  await db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    const retirement = command.action === "retire";
    const retiredAt = retirement ? new Date() : null;
    if (command.kind === "legacy") {
      const [result] = await tx.update(students).set({
        retiredAt,
        retiredWithPublicCredit: retirement
          ? sql`${students.retiredWithPublicCredit} OR ${students.profileStatus} = 'published'` : false,
        profileStatus: "unpublished",
        publicationManagedLocally: true,
      }).where(and(eq(students.id, command.id), isNull(students.mergedIntoId),
        retirement ? sql`${students.retiredAt} IS NULL` : sql`${students.retiredAt} IS NOT NULL`,
      )).returning({ id: students.id });
      if (result) return;
    } else if (uuid.safeParse(command.id).success) {
      const [result] = await tx.update(studentProfiles).set({
        retiredAt,
        retiredWithPublicCredit: retirement
          ? sql`${studentProfiles.retiredWithPublicCredit} OR ${studentProfiles.publicationStatus} = 'published'` : false,
        publicationStatus: "unpublished",
        updatedAt: new Date(),
      }).where(and(eq(studentProfiles.id, command.id),
        retirement ? sql`${studentProfiles.retiredAt} IS NULL` : sql`${studentProfiles.retiredAt} IS NOT NULL`,
      )).returning({ id: studentProfiles.id });
      if (result) return;
    }
    throw new ProjectError("EDIT_CONFLICT", 409, "No matching profile in the expected state. Reload the profile list.");
  });
}

export async function searchLifecycleProfiles(db: Database, actor: string, query: string) {
  const pattern = `%${escapeLike(query)}%`;
  return db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    const legacy = await tx.select({
      id: students.id, name: students.name, retiredAt: students.retiredAt,
      publicationStatus: students.profileStatus,
    }).from(students).where(and(ilike(students.name, pattern), isNull(students.mergedIntoId))).orderBy(students.name, students.id).limit(20);
    const selfService = await tx.select({
      id: studentProfiles.id, name: authUsers.name, retiredAt: studentProfiles.retiredAt,
      publicationStatus: studentProfiles.publicationStatus,
    }).from(studentProfiles).innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
      .where(ilike(authUsers.name, pattern)).orderBy(authUsers.name, studentProfiles.id).limit(20);
    return [
      ...legacy.map(profile => ({ ...profile, kind: "legacy" as const })),
      ...selfService.map(profile => ({ ...profile, kind: "self-service" as const })),
    ];
  });
}
