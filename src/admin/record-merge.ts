import "server-only";

import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import type { MergeKind } from "@/db/queries/merged-record";
import {
  adminEvents, inquiries, legacyIdentityMap, legacyStudentImport, partnerCollaborations,
  partnerCompanies, partnerInquiries, partnerRequests, profileClaims, projectContributors,
  projectVerifiedPartners, students,
} from "@/db/schema";
import { fail, lockStaff } from "./service";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
const mergePair = z.object({
  kind: z.enum(["students", "companies"]),
  survivorId: z.string().min(1).max(128),
  duplicateId: z.string().min(1).max(128),
});
export const mergeCommand = z.discriminatedUnion("action", [
  mergePair.extend({ action: z.literal("preview") }).strict(),
  mergePair.extend({ action: z.literal("merge"), revision: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
]);
type Pair = z.infer<typeof mergePair>;

export async function mergeChoices(db: Database, actor: string) {
  return db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    const studentRows = await tx.select({ id: students.id, name: students.name, status: students.profileStatus })
      .from(students).where(isNull(students.mergedIntoId)).orderBy(students.name, students.id);
    const companyRows = await tx.select({ id: partnerCompanies.id, name: sql<string>`${partnerCompanies.content}->>'name'`, status: partnerCompanies.status })
      .from(partnerCompanies).where(isNull(partnerCompanies.mergedIntoId)).orderBy(sql`${partnerCompanies.content}->>'name'`, partnerCompanies.id);
    return { students: studentRows, companies: companyRows };
  });
}

async function legacyAliases(tx: Tx, kind: MergeKind, ids: string[]) {
  return tx.select({ legacyId: legacyIdentityMap.legacyId }).from(legacyIdentityMap)
    .where(and(eq(legacyIdentityMap.entityType, kind), inArray(legacyIdentityMap.internalId, ids)))
    .orderBy(legacyIdentityMap.legacyId);
}

async function studentPlan(tx: Tx, { survivorId, duplicateId }: Pair) {
  // Claims lock this metadata row before changing ownership or inserting claims.
  const metadata = await tx.select().from(legacyStudentImport)
    .where(inArray(legacyStudentImport.studentId, [survivorId, duplicateId]))
    .orderBy(legacyStudentImport.studentId).for("update");
  const profiles = await tx.select().from(students)
    .where(or(inArray(students.id, [survivorId, duplicateId]), eq(students.mergedIntoId, duplicateId)))
    .orderBy(students.id).for("update");
  const survivor = profiles.find(row => row.id === survivorId);
  const duplicate = profiles.find(row => row.id === duplicateId);
  if (!survivor || !duplicate || survivor.mergedIntoId || duplicate.mergedIntoId) {
    fail("MERGE_UNAVAILABLE", 409, "Choose two current student records.");
  }
  if (duplicate.profileStatus === "published" && survivor.profileStatus !== "published") {
    fail("SURVIVOR_UNAVAILABLE", 409, "Choose a published survivor for a public student portfolio.");
  }
  const from = metadata.find(row => row.studentId === duplicateId);
  const to = metadata.find(row => row.studentId === survivorId);
  if (from?.ownerUserId && to?.ownerUserId) {
    fail("OWNER_CONFLICT", 409, "Both student records have owners. Resolve ownership before merging.");
  }
  const credits = await tx.select().from(projectContributors)
    .where(inArray(projectContributors.studentId, [survivorId, duplicateId])).orderBy(projectContributors.projectId, projectContributors.studentId);
  const movingCredits = credits.filter(row => row.studentId === duplicateId);
  const existingCredits = new Map(credits.filter(row => row.studentId === survivorId).map(row => [row.projectId, row]));
  const claims = await tx.select({
    id: profileClaims.id, studentId: profileClaims.studentId, claimantUserId: profileClaims.claimantUserId, status: profileClaims.status,
  }).from(profileClaims).where(inArray(profileClaims.studentId, [survivorId, duplicateId])).orderBy(profileClaims.id);
  const movingClaims = claims.filter(row => row.studentId === duplicateId);
  const pending = new Set(claims.filter(row => row.studentId === survivorId && row.status === "pending").map(row => row.claimantUserId));
  const overlappingClaims = movingClaims.filter(row => row.status === "pending" && pending.has(row.claimantUserId)).map(row => row.id);
  const messages = await tx.select({ id: inquiries.id }).from(inquiries).where(eq(inquiries.studentId, duplicateId)).orderBy(inquiries.id);
  const aliases = profiles.filter(row => row.mergedIntoId === duplicateId).map(row => row.id);
  const identities = await legacyAliases(tx, "students", [duplicateId, ...aliases]);
  return {
    preview: {
      survivor: survivor.name, duplicate: duplicate.name,
      relationships: {
        Projects: movingCredits.map(row => row.projectId),
        "Contributor credits": movingCredits.map(row => `${row.projectId} · ${row.role}`),
        Claims: movingClaims.map(row => row.id),
        "Overlapping pending claims to close": overlappingClaims,
        Inquiries: messages.map(row => row.id),
        "Legacy identities": identities.map(row => row.legacyId),
        "Existing redirects": aliases,
        "Ownership transfers": from?.ownerUserId ? [from.ownerUserId] : [],
      },
    },
    revisionState: { credits, claims, from: from?.ownerUserId, to: to?.ownerUserId },
    async apply() {
      if (from && !to) {
        await tx.insert(legacyStudentImport).values({ ...from, studentId: survivorId, ownerUserId: null });
      }
      if (from?.ownerUserId) {
        await tx.update(legacyStudentImport).set({ ownerUserId: null }).where(eq(legacyStudentImport.studentId, duplicateId));
        await tx.update(legacyStudentImport).set({ ownerUserId: from.ownerUserId }).where(eq(legacyStudentImport.studentId, survivorId));
      }
      if (overlappingClaims.length) {
        await tx.update(profileClaims).set({ status: "rejected" }).where(inArray(profileClaims.id, overlappingClaims));
      }
      if (movingClaims.length) {
        await tx.update(profileClaims).set({ studentId: survivorId }).where(eq(profileClaims.studentId, duplicateId));
      }
      for (const credit of movingCredits) {
        const existing = existingCredits.get(credit.projectId);
        const onProject = and(eq(projectContributors.projectId, credit.projectId), eq(projectContributors.studentId, duplicateId));
        if (!existing) {
          await tx.update(projectContributors).set({ studentId: survivorId }).where(onProject);
          continue;
        }
        const role = [...new Set([existing.role, credit.role])].join(" / ");
        await tx.update(projectContributors).set({ role })
          .where(and(eq(projectContributors.projectId, credit.projectId), eq(projectContributors.studentId, survivorId)));
        await tx.delete(projectContributors).where(onProject);
      }
      await tx.update(inquiries).set({ studentId: survivorId, sourceId: survivorId }).where(eq(inquiries.studentId, duplicateId));
      await tx.update(students).set({
        mergedIntoId: survivorId, profileStatus: "unpublished", publicationManagedLocally: true, retiredWithPublicCredit: false,
      }).where(inArray(students.id, [duplicateId, ...aliases]));
    },
  };
}

async function companyPlan(tx: Tx, { survivorId, duplicateId }: Pair) {
  if (!z.uuid().safeParse(survivorId).success || !z.uuid().safeParse(duplicateId).success) {
    fail("MERGE_UNAVAILABLE", 422, "Choose two valid company records.");
  }
  const companies = await tx.select().from(partnerCompanies)
    .where(or(inArray(partnerCompanies.id, [survivorId, duplicateId]), eq(partnerCompanies.mergedIntoId, duplicateId)))
    .orderBy(partnerCompanies.id).for("update");
  const survivor = companies.find(row => row.id === survivorId);
  const duplicate = companies.find(row => row.id === duplicateId);
  if (!survivor || !duplicate || survivor.mergedIntoId || duplicate.mergedIntoId) {
    fail("MERGE_UNAVAILABLE", 409, "Choose two current company records.");
  }
  if (duplicate.status === "published" && survivor.status !== "published") {
    fail("SURVIVOR_UNAVAILABLE", 409, "Choose a published survivor for a public company.");
  }
  const collaborations = await tx.select({ id: partnerCollaborations.id, version: partnerCollaborations.version })
    .from(partnerCollaborations).where(eq(partnerCollaborations.companyId, duplicateId)).orderBy(partnerCollaborations.id);
  const associations = await tx.select().from(projectVerifiedPartners)
    .where(inArray(projectVerifiedPartners.companyId, [survivorId, duplicateId]))
    .orderBy(projectVerifiedPartners.projectId, projectVerifiedPartners.companyId);
  const movingAssociations = associations.filter(row => row.companyId === duplicateId);
  const requests = await tx.select({ id: partnerRequests.id }).from(partnerRequests)
    .where(eq(partnerRequests.companyId, duplicateId)).orderBy(partnerRequests.id);
  const messages = await tx.select({ id: partnerInquiries.id }).from(partnerInquiries)
    .where(eq(partnerInquiries.companyId, duplicateId)).orderBy(partnerInquiries.id);
  const aliases = companies.filter(row => row.mergedIntoId === duplicateId).map(row => row.id);
  const identities = await legacyAliases(tx, "companies", [duplicateId, ...aliases]);
  return {
    preview: {
      survivor: survivor.content.name, duplicate: duplicate.content.name,
      relationships: {
        Collaborations: collaborations.map(row => row.id),
        "Verified project associations": movingAssociations.map(row => row.projectId),
        Requests: requests.map(row => row.id),
        Inquiries: messages.map(row => row.id),
        "Legacy identities": identities.map(row => row.legacyId),
        "Existing redirects": aliases,
      },
    },
    revisionState: { collaborations, associations, survivorVersion: survivor.version, duplicateVersion: duplicate.version },
    async apply() {
      await tx.update(partnerCollaborations).set({
        companyId: survivorId,
        content: sql`jsonb_set(${partnerCollaborations.content}, '{companyId}', to_jsonb(${survivorId}::text))`,
        version: sql`${partnerCollaborations.version} + 1`,
      }).where(eq(partnerCollaborations.companyId, duplicateId));
      await tx.update(partnerRequests).set({ companyId: survivorId }).where(eq(partnerRequests.companyId, duplicateId));
      if (movingAssociations.length) {
        const existingProjects = new Set(associations.filter(row => row.companyId === survivorId).map(row => row.projectId));
        const overlap = movingAssociations.filter(row => existingProjects.has(row.projectId)).map(row => row.projectId);
        if (overlap.length) {
          await tx.delete(projectVerifiedPartners).where(and(eq(projectVerifiedPartners.companyId, duplicateId),
            inArray(projectVerifiedPartners.projectId, overlap)));
        }
        await tx.update(projectVerifiedPartners).set({ companyId: survivorId }).where(eq(projectVerifiedPartners.companyId, duplicateId));
      }
      await tx.update(partnerInquiries).set({ companyId: survivorId }).where(eq(partnerInquiries.companyId, duplicateId));
      const sources = new Map([...survivor.sources, ...duplicate.sources]
        .map(source => [JSON.stringify([source.sourceUrl, source.timestamp]), source]));
      if (sources.size > survivor.sources.length) {
        await tx.update(partnerCompanies).set({
          sources: [...sources.values()], version: sql`${partnerCompanies.version} + 1`, updatedAt: new Date(),
        }).where(eq(partnerCompanies.id, survivorId));
      }
      await tx.update(partnerCompanies).set({
        status: "merged", mergedIntoId: survivorId, version: sql`${partnerCompanies.version} + 1`, updatedAt: new Date(),
      }).where(inArray(partnerCompanies.id, [duplicateId, ...aliases]));
    },
  };
}

export async function mergeRecords(db: Database, actorUserId: string, command: z.infer<typeof mergeCommand>) {
  const { kind, survivorId, duplicateId } = command;
  return db.transaction(async tx => {
    await lockStaff(tx, actorUserId, true);
    if (survivorId === duplicateId) fail("SAME_RECORD", 422, "Choose two different records.");
    // Serialize canonicalization with legacy imports, including preview snapshots.
    await tx.execute(sql`select pg_advisory_xact_lock(192843, 17)`);
    const { preview, revisionState, apply } = await (kind === "students" ? studentPlan : companyPlan)(tx, command);
    const revision = createHash("sha256").update(JSON.stringify({ kind, survivorId, duplicateId, preview, revisionState })).digest("hex");
    if (command.action === "preview") return { preview, revision };
    if (revision !== command.revision) fail("EDIT_CONFLICT", 409, "The records changed. Preview the merge again.");
    await apply();
    await tx.insert(adminEvents).values({
      actorUserId, action: kind === "students" ? "student_profiles_merged" : "companies_merged",
      note: "Staff duplicate resolution.",
      snapshot: { survivorId, duplicateId, ...preview, previousRelationships: revisionState },
    });
    return { merged: true };
  });
}
