import "./setup";

import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import source from "../../data/fixtures/final/legacy_export.json";
import { recoverMaintainer } from "@/admin/maintainer-recovery";
import { mergeRecords } from "@/admin/record-merge";
import { POST as postMerge } from "@/app/api/admin/merge-duplicates/route";
import { POST as postRecovery } from "@/app/api/admin/maintainer-recovery/route";
import { createDatabase } from "@/db/client";
import { queryPublicProject } from "@/db/queries/project-detail";
import { queryPublicStudentProfile } from "@/db/queries/student-profile";
import {
  adminEvents, authUsers, legacyIdentityMap, legacyStudentImport, partnerCollaborations, partnerCompanies,
  partnerRequests, profileClaims, projectContributions, projectContributors, projectMaintainerTransfers, projectMemberships,
  projectRoles, projectVerifiedPartners, projects, studentAffiliations, studentProfiles, students, studioRoles,
} from "@/db/schema";
import { importLegacyExport } from "@/fixtures/legacy-import";
import { publicPartner } from "@/partners/service";
import { getProjectEditorData, listMaintainedProjects } from "@/projects/service";
import { proxy } from "@/proxy";

vi.mock("server-only", () => ({}));
vi.mock("@/auth/server", async importOriginal => ({
  ...await importOriginal<typeof import("@/auth/server")>(),
  requireAuthenticatedRequestUser: async () => ({ id: "fixture-outsider" }),
}));

const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!);
const staff = "fixture-staff";
const owner = "fixture-owner";
const contributor = "fixture-contributor";
const outsider = "fixture-outsider";
const replacement = "fixture-verified-replacement";
const site = "https://platform.example.test";

const fixture = structuredClone(source);
fixture.projects[0].contributors.push({ student_legacy_id: "LS04", role: "World Builder" });
fixture.projects[1].contributors.push({ student_legacy_id: "LS04", role: "Level Design" });
fixture.collaborations[3].project_legacy_ids.push("LP02");
fixture.collaborations.push({ ...structuredClone(fixture.collaborations[2]), legacy_id: "LCO5", company_legacy_id: "LC02" });
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await importLegacyExport(db, fixture);
  await db.insert(authUsers).values([staff, owner, contributor, outsider, replacement].map(id => ({
    id, name: id, email: `${id}@example.test`,
  })));
  await db.insert(studioRoles).values({ userId: staff, role: "xr_admin" });
  await db.insert(studentAffiliations).values([owner, contributor, replacement].map(userId => ({
    userId, institutionalEmail: `${userId}@algoma.example`, verifiedAt: new Date("2026-11-01"),
  })));
});
afterAll(() => client.end());

async function id(entityType: typeof legacyIdentityMap.$inferSelect.entityType, legacyId: string) {
  const [identity] = await db.select().from(legacyIdentityMap)
    .where(and(eq(legacyIdentityMap.entityType, entityType), eq(legacyIdentityMap.legacyId, legacyId)));
  if (!identity) throw new Error(`Missing fixture identity ${legacyId}`);
  return identity.internalId;
}

async function preview(kind: "students" | "companies", survivorId: string, duplicateId: string) {
  const pair = { kind, survivorId, duplicateId };
  const result = await mergeRecords(db, staff, { ...pair, action: "preview" });
  if (!result.preview || !result.revision) throw new Error("Merge preview missing");
  return { ...result, command: { ...pair, action: "merge" as const, revision: result.revision } };
}

async function expectRedirect(path: string, target: string) {
  const response = await proxy(new NextRequest(site + path));
  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(site + target);
}

test("student merge preserves projects, combines overlapping credits, moves claims and redirects old IDs", async () => {
  const survivorId = await id("students", "LS01");
  const duplicateId = await id("students", "LS04");
  const shared = await id("projects", "LP01");
  const museum = await id("projects", "LP02");
  await db.update(legacyStudentImport).set({ ownerUserId: owner }).where(eq(legacyStudentImport.studentId, duplicateId));
  const [claim] = await db.insert(profileClaims).values({
    studentId: duplicateId, claimantUserId: owner, status: "approved",
  }).returning();

  expect(await queryPublicStudentProfile(db, duplicateId)).not.toBeNull();
  const plan = await preview("students", survivorId, duplicateId);
  expect(plan.preview.relationships).toMatchObject({
    Projects: expect.arrayContaining([shared, museum]), Claims: [claim.id], "Legacy identities": ["LS04"],
  });
  const [secondClaim] = await db.insert(profileClaims).values({ studentId: duplicateId, claimantUserId: contributor }).returning();
  await expect(mergeRecords(db, staff, plan.command)).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
  const current = await preview("students", survivorId, duplicateId);
  await expect(mergeRecords(db, staff, current.command)).resolves.toEqual({ merged: true });

  expect(await db.select().from(students).where(eq(students.id, duplicateId))).toMatchObject([
    { mergedIntoId: survivorId, profileStatus: "unpublished" },
  ]);
  expect(await db.select().from(projectContributors).where(eq(projectContributors.studentId, duplicateId))).toEqual([]);
  expect(await db.select().from(projectContributors).where(eq(projectContributors.studentId, survivorId))).toEqual(expect.arrayContaining([
    expect.objectContaining({ projectId: shared, role: "XR Developer / World Builder" }),
    expect.objectContaining({ projectId: museum, role: "Level Design" }),
  ]));
  expect(await db.select().from(profileClaims).where(eq(profileClaims.studentId, survivorId))).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: claim.id, status: "approved" }),
    expect.objectContaining({ id: secondClaim.id, status: "pending" }),
  ]));
  expect(await db.select().from(legacyStudentImport).where(eq(legacyStudentImport.studentId, survivorId))).toMatchObject([{ ownerUserId: owner }]);
  expect(await db.select().from(adminEvents).where(eq(adminEvents.action, "student_profiles_merged"))).toMatchObject([{ actorUserId: staff }]);
  expect(await queryPublicStudentProfile(db, duplicateId)).toBeNull();
  expect(await queryPublicStudentProfile(db, survivorId)).not.toBeNull();
  await expectRedirect(`/students/${duplicateId}`, `/students/${survivorId}`);
  await expectRedirect("/students/LS04", `/students/${survivorId}`);
  expect((await proxy(new NextRequest(`${site}/students/${survivorId}`))).headers.get("location")).toBeNull();

  await importLegacyExport(db, fixture);
  expect(await db.select().from(projectContributors).where(eq(projectContributors.studentId, duplicateId))).toEqual([]);
  expect(await queryPublicProject(db, shared)).not.toBeNull();
  expect(await queryPublicProject(db, museum)).not.toBeNull();
  await expectRedirect("/students/LS04", `/students/${survivorId}`);
});

test("company merge preserves collaboration links and visibility across a re-import", async () => {
  const survivorId = await id("companies", "LC01");
  const duplicateId = await id("companies", "LC02");
  const collaborationId = await id("collaborations", "LCO4");
  const privateId = await id("collaborations", "LCO5");
  const projectId = await id("projects", "LP02");
  const sharedId = await id("projects", "LP01");
  const [association, overlapping, existing] = await db.insert(partnerRequests).values([
    { projectId, companyId: duplicateId },
    { projectId: sharedId, companyId: duplicateId },
    { projectId: sharedId, companyId: survivorId },
  ].map(row => ({
    ...row, kind: "association" as const, actorUserId: owner, status: "approved" as const,
    reviewedBy: staff, suggestedCompany: "", note: "Fixture review", evidence: "",
  }))).returning();
  await db.insert(projectVerifiedPartners).values([association, overlapping, existing].map(row => ({
    requestId: row.id, companyId: row.companyId!, projectId: row.projectId,
  })));
  const before = await publicPartner(db, duplicateId);
  expect(before).not.toBeNull();
  const plan = await preview("companies", survivorId, duplicateId);
  expect(plan.preview.relationships).toMatchObject({
    Collaborations: expect.arrayContaining([collaborationId, privateId]), "Legacy identities": ["LC02"],
    "Verified project associations": expect.arrayContaining([projectId, sharedId]),
  });
  await mergeRecords(db, staff, plan.command);
  await importLegacyExport(db, fixture);
  expect(await db.select().from(partnerCompanies).where(eq(partnerCompanies.id, duplicateId))).toMatchObject([
    { mergedIntoId: survivorId, status: "merged" },
  ]);
  expect(await db.select().from(partnerCollaborations).where(eq(partnerCollaborations.id, collaborationId))).toMatchObject([
    { companyId: survivorId, content: { companyId: survivorId, visibility: fixture.collaborations[3].visibility, projectIds: [projectId] } },
  ]);
  const company = await publicPartner(db, survivorId);
  expect(company?.collaborations.some(row => row.id === privateId)).toBe(false);
  expect(await db.select().from(projectVerifiedPartners).where(eq(projectVerifiedPartners.companyId, duplicateId))).toEqual([]);
  expect(await db.select().from(projectVerifiedPartners).where(eq(projectVerifiedPartners.companyId, survivorId))).toEqual(expect.arrayContaining([
    { companyId: survivorId, projectId, requestId: association.id },
    { companyId: survivorId, projectId: sharedId, requestId: existing.id },
  ]));
  expect(await db.select().from(partnerRequests).where(eq(partnerRequests.id, overlapping.id))).toMatchObject([
    { companyId: survivorId, status: "approved" },
  ]);
  expect(company?.collaborations.find(row => row.id === collaborationId))
    .toEqual(before?.collaborations.find(row => row.id === collaborationId));
  expect(await db.select().from(adminEvents).where(eq(adminEvents.action, "companies_merged"))).toMatchObject([{ actorUserId: staff }]);
  await expectRedirect(`/partners/${duplicateId}`, `/partners/${survivorId}`);
  await expectRedirect("/partners/LC02", `/partners/${survivorId}`);
});

test("maintainer recovery retains contributor and transfer history on the same project", async () => {
  const projectId = "fixture-recovery-project";
  const role = "fixture-producer";
  const [profile] = await db.insert(studentProfiles).values({ ownerUserId: contributor }).returning();
  await db.insert(projectRoles).values({ id: role, name: "Fixture producer", displayOrder: 987 });
  await db.insert(projects).values({
    id: projectId, title: "Fixture recovery project", description: "", domain: "", origin: "student", maintainerUserId: owner,
  });
  const [membership] = await db.insert(projectMemberships).values({
    projectId, profileId: profile.id, proposedRoleId: role, invitedByUserId: owner,
    state: "accepted", acceptedAt: new Date("2026-11-01"),
  }).returning();
  const [credit] = await db.insert(projectContributions).values({
    membershipId: membership.id, roleId: role, statement: "Fixture contribution", publicVisible: false,
  }).returning();
  const [transfer] = await db.insert(projectMaintainerTransfers).values({
    projectId, fromUserId: owner, toMembershipId: membership.id, projectVersion: 1,
  }).returning();

  const reason = "Original maintainer is unavailable";
  await expect(recoverMaintainer(db, staff, { projectId, version: 1, targetUserId: outsider, reason }))
    .rejects.toMatchObject({ code: "MAINTAINER_INELIGIBLE" });
  await recoverMaintainer(db, staff, { projectId, version: 1, targetUserId: contributor, reason });
  await expect(recoverMaintainer(db, staff, { projectId, version: 1, targetUserId: replacement, reason }))
    .rejects.toMatchObject({ code: "EDIT_CONFLICT" });
  await recoverMaintainer(db, staff, { projectId, version: 2, targetUserId: replacement, reason });
  expect(await listMaintainedProjects({ db, actorUserId: replacement })).toMatchObject([{ id: projectId }]);
  expect(await getProjectEditorData({ db, projectId, actorUserId: replacement })).toMatchObject({ project: { id: projectId, version: 3 } });
  await expect(getProjectEditorData({ db, projectId, actorUserId: owner })).rejects.toMatchObject({ status: 403 });
  expect(await db.select().from(projects).where(eq(projects.id, projectId))).toMatchObject([{ maintainerUserId: replacement }]);
  expect(await db.select().from(projectMemberships).where(eq(projectMemberships.projectId, projectId))).toEqual([membership]);
  expect(await db.select().from(projectContributions).where(eq(projectContributions.membershipId, membership.id))).toEqual([credit]);
  expect(await db.select().from(projectMaintainerTransfers).where(eq(projectMaintainerTransfers.id, transfer.id))).toMatchObject([{ state: "cancelled" }]);
  const events = await db.select().from(adminEvents).where(eq(adminEvents.action, "project_maintainer_recovered"));
  expect(events.map(row => row.snapshot)).toEqual(expect.arrayContaining([
    expect.objectContaining({ projectId, previousMaintainerUserId: owner, maintainerUserId: contributor }),
    expect.objectContaining({ projectId, previousMaintainerUserId: contributor, maintainerUserId: replacement }),
  ]));
});

test("signed-in non-staff cannot preview a merge or call either mutation API", async () => {
  const origin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : site;
  const request = (path: string, body: object) => new Request(origin + path, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const pair = { kind: "students", survivorId: await id("students", "LS01"), duplicateId: await id("students", "LS02") };
  const mergePath = "/api/admin/merge-duplicates";
  expect((await postMerge(request(mergePath, { action: "preview", ...pair }))).status).toBe(403);
  expect((await postMerge(request(mergePath, { action: "merge", ...pair, revision: "0".repeat(64) }))).status).toBe(403);
  const recovery = { projectId: "fixture-recovery-project", targetUserId: outsider, version: 1, reason: "Fixture test" };
  expect((await postRecovery(request("/api/admin/maintainer-recovery", recovery))).status).toBe(403);
});
