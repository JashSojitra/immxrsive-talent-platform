import "./setup";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectDetailView } from "@/components/project-detail/ProjectDetailView";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import source from "../../data/fixtures/final/legacy_export.json";
import expected from "../../data/fixtures/final/legacy_expected_results.json";
import { createDatabase } from "@/db/client";
import { queryPublicProject } from "@/db/queries/project-detail";
import { queryTalentDirectory } from "@/db/queries/talent";
import { parseTalentQuery } from "@/validation/talent-query";
import { changeOwnedLifecycle } from "@/profile/lifecycle";
import { queryRetiredStudentProfile, queryPublicStudentProfile } from "@/db/queries/student-profile";
import {
  authUsers, legacyIdentityMap, legacyStudentImport, partnerCollaborationProjects,
  partnerCollaborations, partnerCompanies, projectAssets, projectContributors, projects,
  studentProfiles, students,
} from "@/db/schema";
import { importLegacyExport } from "@/fixtures/legacy-import";
import { legacyExportSchema } from "@/fixtures/legacy-schema";
import { publicPartner } from "@/partners/service";

vi.mock("server-only", () => ({}));

const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
});

beforeEach(async () => {
  await db.delete(partnerCollaborationProjects);
  await db.delete(partnerCollaborations);
  await db.delete(partnerCompanies);
  await db.delete(projects);
  await db.delete(students);
  await db.delete(legacyIdentityMap);
});

afterAll(() => client.end());

async function internalId(entityType: typeof legacyIdentityMap.$inferSelect.entityType, legacyId: string) {
  const [identity] = await db.select().from(legacyIdentityMap).where(and(
    eq(legacyIdentityMap.entityType, entityType), eq(legacyIdentityMap.legacyId, legacyId),
  ));
  if (!identity) throw new Error(`Missing fixture identity: ${legacyId}`);
  return identity.internalId;
}

test("dry run and import produce the supplied validation report and preserve visibility", async () => {
  const preview = await importLegacyExport(db, source, { dryRun: true });
  expect(preview.validation).toEqual(expected);
  expect(await db.select().from(legacyIdentityMap)).toEqual([]);
  expect(await db.select().from(students)).toEqual([]);
  expect(await db.select().from(partnerCompanies)).toEqual([]);

  const result = await importLegacyExport(db, source);
  expect(result.validation).toEqual(expected);
  expect(result.counts).toEqual(preview.counts);
  expect(result.counts).toEqual({
    students: { created: 6, updated: 0, skipped: 0, conflict: 1 },
    projects: { created: 3, updated: 0, skipped: 0, conflict: 1 },
    companies: { created: 3, updated: 0, skipped: 0, conflict: 1 },
    collaborations: { created: 4, updated: 0, skipped: 0, conflict: 0 },
  });
  expect(await db.select().from(students)).toHaveLength(6);
  expect(await db.select().from(projects)).toHaveLength(3);
  expect(await db.select().from(partnerCompanies)).toHaveLength(3);
  expect(await db.select().from(partnerCollaborations)).toHaveLength(4);

  const sharedId = await internalId("projects", "LP01");
  const shared = await db.select().from(projectContributors).where(eq(projectContributors.projectId, sharedId));
  const first = await internalId("students", "LS01");
  const second = await internalId("students", "LS02");
  expect(shared).toEqual(expect.arrayContaining([
    expect.objectContaining({ studentId: first, role: "XR Developer" }),
    expect.objectContaining({ studentId: second, role: "Interaction Developer" }),
  ]));
  expect(shared).toHaveLength(2);
  expect(await internalId("students", "LS04")).not.toBe(first);
  const museum = await internalId("projects", "LP02");
  expect(await db.select().from(projectContributors).where(eq(projectContributors.projectId, museum)))
    .toEqual([expect.objectContaining({ studentId: await internalId("students", "LS03"), role: "3D Artist" })]);

  const company = await publicPartner(db, await internalId("companies", "LC01"));
  expect(company?.collaborations.map(item => item.status).sort()).toEqual(["current", "past"]);
  expect(company?.collaborations.every(item => item.projects[0]?.id === sharedId)).toBe(true);
  const privatePartner = await publicPartner(db, await internalId("companies", "LC03"));
  expect(privatePartner?.collaborations).toEqual([]);
  const [privateCollaboration] = await db.select().from(partnerCollaborations)
    .where(eq(partnerCollaborations.id, await internalId("collaborations", "LCO3")));
  expect(privateCollaboration.content.visibility).toBe("private");
  expect(privateCollaboration.content.projectIds).toEqual([museum]);

  const [metadata] = await db.select().from(legacyStudentImport).where(eq(legacyStudentImport.studentId, second));
  expect(metadata).toMatchObject({
    legacyEmail: "daniel.kim@alumni.example", sourceClaimed: false, availabilityConfirmed: "2024-06-01",
  });
  const publicProfile = await queryPublicStudentProfile(db, second);
  expect(publicProfile).toMatchObject({ id: second, status: "alumni", availabilityState: "stale" });
  expect(publicProfile).not.toHaveProperty("availability");
  expect(JSON.stringify(publicProfile)).not.toContain(metadata.legacyEmail);
  expect(await queryPublicStudentProfile(db, await internalId("students", "LS05"))).not.toBeNull();
  const retiredId = await internalId("students", "LS06");
  expect(await queryPublicStudentProfile(db, retiredId)).toBeNull();
  expect(await queryRetiredStudentProfile(db, retiredId)).toBe(true);
  const retiredProject = await queryPublicProject(db, await internalId("projects", "LP03"));
  expect(retiredProject?.contributors).toContainEqual(expect.objectContaining({ studentId: retiredId, profileUrl: "" }));
  expect(await db.select().from(authUsers)).toEqual([]);
  expect(await db.select().from(studentProfiles)).toEqual([]);
});

test("retired owner loses the portfolio link while the shared project and collaboration still render", async () => {
  await importLegacyExport(db, source);
  const graduated = structuredClone(source);
  graduated.students[0].status = "alumni";
  await importLegacyExport(db, graduated);
  const first = await internalId("students", "LS01");
  expect(await queryPublicStudentProfile(db, first)).toMatchObject({ id: first, status: "alumni" });
  const second = await internalId("students", "LS02");
  const projectId = await internalId("projects", "LP01");
  const companyId = await internalId("companies", "LC01");
  const userId = "final-retirement-fixture-owner";
  await db.insert(authUsers).values({ id: userId, name: "Fixture owner", email: "retirement-fixture@example.test" });

  try {
    await db.update(legacyStudentImport).set({ ownerUserId: userId }).where(eq(legacyStudentImport.studentId, first));
    const before = await queryPublicProject(db, projectId);
    expect(before?.contributors.find(credit => credit.studentId === first)?.profileUrl).toBe(`/students/${first}`);
    await changeOwnedLifecycle(db, userId, { action: "retire" });

    expect(await queryPublicStudentProfile(db, first)).toBeNull();
    expect(await queryRetiredStudentProfile(db, first)).toBe(true);
    const directory = await queryTalentDirectory(db, parseTalentQuery(new URLSearchParams(), new Set()));
    expect(directory.items.some(item => item.id === first)).toBe(false);
    const project = await queryPublicProject(db, projectId);
    if (!project) throw new Error("Shared project disappeared after retirement.");
    expect(project.contributors).toEqual(expect.arrayContaining([
      expect.objectContaining({ studentId: first, name: source.students[0].name, profileUrl: "" }),
      expect.objectContaining({ studentId: second, role: "Interaction Developer", profileUrl: `/students/${second}` }),
    ]));
    const markup = renderToStaticMarkup(createElement(ProjectDetailView, { project }));
    expect(markup).toContain(source.students[0].name);
    expect(markup).not.toContain(`href="/students/${first}"`);
    expect(markup).toContain(`href="/students/${second}"`);
    expect((await publicPartner(db, companyId))?.collaborations.some(
      item => item.projects.some(related => related.id === projectId),
    )).toBe(true);

    // The course fixture omits optional fields such as headline; parse the
    // clone so the refreshed export has the importer's full student shape.
    const refreshed = legacyExportSchema.parse(structuredClone(source));
    refreshed.students[0].headline = "Updated historical headline";
    const reimport = await importLegacyExport(db, refreshed);
    expect(reimport.counts.students).toMatchObject({ updated: 1 });
    expect(await queryRetiredStudentProfile(db, first)).toBe(true);
  } finally {
    await db.delete(authUsers).where(eq(authUsers.id, userId));
  }
});

test("re-import skips identical source and updates names, repository URLs and domains in place", async () => {
  await importLegacyExport(db, source);
  const repeat = await importLegacyExport(db, source);
  expect(repeat.validation).toEqual(expected);
  for (const [entity, count] of Object.entries(repeat.counts)) {
    expect(count).toMatchObject({ created: 0, updated: 0, skipped: source[entity as keyof typeof source].length });
  }
  const studentId = await internalId("students", "LS01");
  const projectId = await internalId("projects", "LP01");
  const companyId = await internalId("companies", "LC01");
  const edited = structuredClone(source);
  edited.students[0].name += " Updated";
  edited.projects[0].repository += "-updated";
  edited.companies[0].domain = `updated-${source.companies[0].domain}`;
  const changed = await importLegacyExport(db, edited);
  for (const entity of ["students", "projects", "companies"] as const) {
    expect(changed.counts[entity]).toMatchObject({ created: 0, updated: 1 });
  }
  expect(await internalId("students", "LS01")).toBe(studentId);
  expect(await internalId("projects", "LP01")).toBe(projectId);
  expect(await internalId("companies", "LC01")).toBe(companyId);
  expect((await queryPublicStudentProfile(db, studentId))?.name).toBe(edited.students[0].name);
  expect(await db.select().from(projectAssets).where(eq(projectAssets.projectId, projectId)))
    .toEqual([expect.objectContaining({ assetType: "repository", url: edited.projects[0].repository })]);
  expect((await publicPartner(db, companyId))?.content.website).toBe(`https://${edited.companies[0].domain}/`);
  expect(await db.select().from(legacyIdentityMap)).toHaveLength(16);
});

test("invalid export shapes leave the database untouched and missing company links are reported", async () => {
  const malformed = { ...source, projects: [{ ...source.projects[0], contributors: null }] };
  await expect(importLegacyExport(db, malformed)).rejects.toMatchObject({
    issues: expect.arrayContaining([expect.objectContaining({ path: ["projects", 0, "contributors"] })]),
  });
  expect(await db.select().from(legacyIdentityMap)).toEqual([]);

  const incomplete = { ...source, companies: source.companies.filter(company => company.legacy_id !== "LC03") };
  const report = await importLegacyExport(db, incomplete);
  expect(report.issues).toContainEqual({
    entity: "collaborations", legacy_id: "LCO3", code: "missing_company", reference: "LC03",
  });
  expect(report.counts.collaborations).toEqual({ created: 3, updated: 0, skipped: 1, conflict: 1 });
  expect(await db.select().from(partnerCollaborations)).toHaveLength(3);
});
