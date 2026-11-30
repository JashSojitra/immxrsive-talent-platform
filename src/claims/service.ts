import "server-only";

import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { adminEvents, legacyStudentImport, profileClaims, studentAffiliations, studentProfiles, students } from "@/db/schema";
import { lockStaff } from "@/admin/service";
import { getOwnedLegacyProfile, lockProfileAccount } from "@/profile/legacy-ownership";
import { ProjectError } from "@/projects/service";
import { withoutPublicContacts } from "@/lib/public-contact";
import type { StaffClaimCommand } from "./validation";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type ClaimStatus = typeof profileClaims.$inferSelect.status;

function verifiedEmailMatches(verified: string, legacy: string | null) {
  return legacy !== null && verified.toLowerCase() === legacy.toLowerCase();
}

async function verifiedEmail(tx: Tx, userId: string) {
  const [affiliation] = await tx.select({ email: studentAffiliations.institutionalEmail })
    .from(studentAffiliations).where(and(
      eq(studentAffiliations.userId, userId),
      eq(studentAffiliations.status, "verified"),
    )).for("share");
  if (!affiliation) throw new ProjectError("AFFILIATION_REQUIRED", 403, "The account must have a verified Algoma affiliation.");
  return affiliation.email;
}

async function ownedProfiles(tx: Tx, userId: string) {
  const legacy = await getOwnedLegacyProfile(tx, userId);
  const [privateProfile] = await tx.select({ id: studentProfiles.id })
    .from(studentProfiles).where(eq(studentProfiles.ownerUserId, userId));
  return { legacy, privateProfile };
}

async function requireAvailableOwner(tx: Tx, userId: string) {
  const { legacy, privateProfile } = await ownedProfiles(tx, userId);
  if (legacy || privateProfile) {
    throw new ProjectError("PROFILE_EXISTS", 409, "This account already owns a profile.");
  }
}

async function lockImported(tx: Tx, studentId: string, publishedOnly = false) {
  // Lock the profile before checking ownership or changing the claim queue.
  const [row] = await tx.select({
    ownerUserId: legacyStudentImport.ownerUserId,
    legacyEmail: legacyStudentImport.legacyEmail,
  }).from(legacyStudentImport).innerJoin(students, eq(students.id, legacyStudentImport.studentId))
    .where(and(eq(legacyStudentImport.studentId, studentId), isNull(students.mergedIntoId), publishedOnly ? eq(students.profileStatus, "published") : undefined))
    .for("update", { of: legacyStudentImport });
  const [current] = row ? await tx.select({ id: students.id }).from(students)
    .where(and(eq(students.id, studentId), isNull(students.mergedIntoId),
      publishedOnly ? eq(students.profileStatus, "published") : undefined)).for("share") : [];
  if (!current) throw new ProjectError("PROFILE_NOT_FOUND", 404, "Imported profile not found.");
  return row;
}

function assignOwner(tx: Tx, studentId: string, userId: string) {
  return tx.update(legacyStudentImport).set({ ownerUserId: userId })
    .where(eq(legacyStudentImport.studentId, studentId));
}

function audit(tx: Tx, actorUserId: string, action: string, note: string, snapshot: Record<string, unknown>) {
  return tx.insert(adminEvents).values({ actorUserId, action, note, snapshot });
}

export function listStudentClaims(db: Database, userId: string, query: string) {
  return db.transaction(async tx => {
    const email = await verifiedEmail(tx, userId);
    const { legacy, privateProfile } = await ownedProfiles(tx, userId);
    const history = await tx.select({ id: profileClaims.id, studentId: profileClaims.studentId, name: students.name, status: profileClaims.status })
      .from(profileClaims).innerJoin(students, eq(students.id, profileClaims.studentId))
      .where(eq(profileClaims.claimantUserId, userId)).orderBy(desc(profileClaims.createdAt)).limit(50);
    const candidates = legacy || privateProfile ? [] : await tx.select({
      id: students.id, name: students.name, legacyEmail: legacyStudentImport.legacyEmail,
    }).from(legacyStudentImport).innerJoin(students, eq(students.id, legacyStudentImport.studentId))
      .where(and(eq(students.profileStatus, "published"), isNull(legacyStudentImport.ownerUserId),
        query ? sql`strpos(lower(${students.name}), lower(${query})) > 0` : undefined))
      .orderBy(asc(students.name), asc(students.id)).limit(51);
    return withoutPublicContacts({
      legacy, hasPrivateProfile: Boolean(privateProfile), history, hasMore: candidates.length > 50,
      candidates: candidates.slice(0, 50).map(({ id, name, legacyEmail }) => ({
        id, name, matches: verifiedEmailMatches(email, legacyEmail),
      })),
    });
  });
}

export function requestProfileClaim(db: Database, userId: string, studentId: string) {
  return db.transaction(async tx => {
    const email = await verifiedEmail(tx, userId);
    await lockProfileAccount(tx, userId);
    const profile = await lockImported(tx, studentId, true);
    if (profile.ownerUserId) throw new ProjectError("ALREADY_CLAIMED", 409, "This profile already has an owner.");
    await requireAvailableOwner(tx, userId);
    const [pending] = await tx.select({ id: profileClaims.id }).from(profileClaims)
      .where(and(eq(profileClaims.studentId, studentId), eq(profileClaims.claimantUserId, userId), eq(profileClaims.status, "pending")));
    if (pending) return { status: "pending" as const };
    const status: ClaimStatus = verifiedEmailMatches(email, profile.legacyEmail) ? "approved" : "pending";
    const [claim] = await tx.insert(profileClaims).values({ studentId, claimantUserId: userId, status })
      .returning({ id: profileClaims.id });
    if (status === "approved") await assignOwner(tx, studentId, userId);
    await audit(tx, userId, status === "approved" ? "profile_claim_auto_approved" : "profile_claim_requested",
      status === "approved" ? "Matched the verified institutional email." : "Needs staff review.",
      { claimId: claim.id, studentId, claimantUserId: userId });
    return { status };
  });
}

export function listStaffClaims(db: Database, actor: string) {
  return db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    const pending = await tx.select({
      id: profileClaims.id, studentId: students.id, name: students.name,
      claimantUserId: profileClaims.claimantUserId, ownerUserId: legacyStudentImport.ownerUserId,
    }).from(profileClaims)
      .innerJoin(legacyStudentImport, eq(legacyStudentImport.studentId, profileClaims.studentId))
      .innerJoin(students, eq(students.id, profileClaims.studentId))
      .where(eq(profileClaims.status, "pending")).orderBy(asc(profileClaims.createdAt));
    const owned = await tx.select({
      studentId: legacyStudentImport.studentId, name: students.name, ownerUserId: legacyStudentImport.ownerUserId,
    }).from(legacyStudentImport).innerJoin(students, eq(students.id, legacyStudentImport.studentId))
      .where(isNotNull(legacyStudentImport.ownerUserId)).orderBy(asc(students.name));
    return { pending, owned };
  });
}

export function resolveProfileClaim(db: Database, actor: string, command: StaffClaimCommand) {
  return db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    if (command.action === "reassign") {
      const { studentId, expectedOwnerUserId, targetUserId, reason } = command;
      await verifiedEmail(tx, targetUserId);
      await lockProfileAccount(tx, targetUserId);
      const profile = await lockImported(tx, studentId);
      if (profile.ownerUserId !== expectedOwnerUserId || targetUserId === expectedOwnerUserId) {
        throw new ProjectError("OWNER_CONFLICT", 409, "Reload the profile and choose a different owner.");
      }
      if (actor === targetUserId) throw new ProjectError("SELF_ASSIGNMENT", 403, "Another administrator must perform this reassignment.");
      await requireAvailableOwner(tx, targetUserId);
      await assignOwner(tx, studentId, targetUserId);
      await audit(tx, actor, "profile_owner_reassigned", reason, { studentId, previousOwnerUserId: expectedOwnerUserId, ownerUserId: targetUserId });
      return { status: "reassigned" as const };
    }

    const [claim] = await tx.select().from(profileClaims).where(eq(profileClaims.id, command.claimId));
    if (!claim) throw new ProjectError("CLAIM_NOT_FOUND", 404, "Profile claim not found.");
    const status = command.action === "approve" ? "approved" : "rejected";
    if (status === "approved") {
      await verifiedEmail(tx, claim.claimantUserId);
      await lockProfileAccount(tx, claim.claimantUserId);
    }
    const profile = await lockImported(tx, claim.studentId);
    const [updated] = await tx.update(profileClaims).set({ status })
      .where(and(eq(profileClaims.id, claim.id), eq(profileClaims.status, "pending"))).returning({ id: profileClaims.id });
    if (!updated) throw new ProjectError("CLAIM_RESOLVED", 409, "This claim has already been reviewed.");
    if (status === "approved") {
      if (profile.ownerUserId) throw new ProjectError("ALREADY_CLAIMED", 409, "This profile already has an owner. Use reassignment to recover ownership.");
      if (actor === claim.claimantUserId) throw new ProjectError("SELF_ASSIGNMENT", 403, "Another administrator must review this claim.");
      await requireAvailableOwner(tx, claim.claimantUserId);
      await assignOwner(tx, claim.studentId, claim.claimantUserId);
    }
    await audit(tx, actor, `profile_claim_${status}`, command.reason, {
      claimId: claim.id, studentId: claim.studentId, claimantUserId: claim.claimantUserId,
    });
    return { status };
  });
}
