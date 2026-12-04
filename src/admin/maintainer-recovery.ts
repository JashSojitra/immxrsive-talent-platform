import "server-only";

import { and, eq, sql, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import {
  adminEvents, projectMaintainerTransfers, projectMemberships, projects, studentAffiliations, studentProfiles,
} from "@/db/schema";
import { fail, lockStaff } from "./service";

export const maintainerRecoveryCommand = z.object({
  projectId: z.string().min(1).max(128),
  version: z.number().int().positive(),
  targetUserId: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(1).max(2000),
}).strict();

export async function recoveryProjects(db: Database, actor: string) {
  return db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    return tx.select({
      id: projects.id, title: projects.title, version: projects.version, maintainer: projects.maintainerUserId,
    }).from(projects).where(and(eq(projects.origin, "student"), isNull(projects.deletedAt))).orderBy(projects.title, projects.id);
  });
}

export async function recoverMaintainer(db: Database, actorUserId: string, command: z.infer<typeof maintainerRecoveryCommand>) {
  const { projectId, targetUserId, reason, version } = command;
  return db.transaction(async tx => {
    await lockStaff(tx, actorUserId, true);
    const [project] = await tx.select().from(projects).where(and(eq(projects.id, projectId), isNull(projects.deletedAt))).for("update");
    if (!project || project.origin !== "student") fail("NOT_FOUND", 404, "Student-managed project unavailable.");
    if (project.version !== version) fail("EDIT_CONFLICT", 409, "The project changed. Reload before assigning a maintainer.");
    if (project.maintainerUserId === targetUserId) fail("SAME_MAINTAINER", 422, "Choose a different maintainer.");
    const [contributor] = await tx.select({ id: projectMemberships.id }).from(projectMemberships)
      .innerJoin(studentProfiles, eq(projectMemberships.profileId, studentProfiles.id))
      .where(and(eq(projectMemberships.projectId, projectId), eq(projectMemberships.state, "accepted"),
        eq(studentProfiles.ownerUserId, targetUserId)));
    const [verified] = await tx.select({ id: studentAffiliations.userId }).from(studentAffiliations)
      .where(and(eq(studentAffiliations.userId, targetUserId), eq(studentAffiliations.status, "verified"))).for("share");
    if (!contributor && !verified) fail("MAINTAINER_INELIGIBLE", 422, "Choose an accepted contributor or a verified student.");

    const now = new Date();
    const cancelled = await tx.update(projectMaintainerTransfers).set({ state: "cancelled", respondedAt: now })
      .where(and(eq(projectMaintainerTransfers.projectId, projectId), eq(projectMaintainerTransfers.state, "pending")))
      .returning({ id: projectMaintainerTransfers.id });
    await tx.update(projects).set({ maintainerUserId: targetUserId, version: sql`${projects.version} + 1`, updatedAt: now })
      .where(eq(projects.id, projectId));
    await tx.insert(adminEvents).values({
      actorUserId, action: "project_maintainer_recovered", note: reason,
      snapshot: { projectId, previousMaintainerUserId: project.maintainerUserId, maintainerUserId: targetUserId, cancelledTransfers: cancelled.map(row => row.id) },
    });
    return { saved: true };
  });
}
