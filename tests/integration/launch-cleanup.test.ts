import "./setup";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
// These tests cover how student stories behave once the launch switch turns them on.
vi.mock("@/config/launch", async original => {
  const actual = await original<typeof import("@/config/launch")>();
  return { ...actual, launch: { ...actual.launch, showStudentStories: true } };
});
import { createDatabase } from "@/db/client";
import * as s from "@/db/schema";
import { createAdminHandler } from "@/admin/http";
import { launchCleanupDashboard } from "@/admin/launch-cleanup";
import { emptyContent } from "@/admin/policy";
import { GET as getStudent } from "@/app/api/v1/students/[studentId]/route";
import { GET as getProject } from "@/app/api/v1/projects/[projectId]/route";
import { GET as getTalent } from "@/app/api/v1/talent/route";
import sitemap from "@/app/sitemap";
import { loadHomepage } from "@/components/home/load-homepage";
import { queryPublicProject } from "@/db/queries/project-detail";
import { publicShowcases } from "@/studio/service";
import { publicCompanies, publicPartner } from "@/partners/service";
import { featuredProjects, listPublicProjects, queryPublicProjectDirectory } from "@/projects/public-directory";
import { publicArticle, publicArticles } from "@/updates/service";
import { worldShowcase, worldUpdates } from "@/updates/world";

vi.mock("server-only", () => ({}));

const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!);
const [admin, xrAdmin, curator, owner, teammate] = Array.from({ length: 5 }, () => randomUUID());
const fixtureTitle = "Sample cleanup account";
const request = (path: string) => new Request(`http://localhost${path}`);
const send = (actor: string, body: unknown) => createAdminHandler({
  authorize: async () => ({ id: actor }), database: () => db,
})(new Request("http://localhost/api/admin/launch-cleanup", {
  method: "POST", headers: { origin: "http://localhost", "content-type": "application/json" },
  body: JSON.stringify(body),
}), "launch-cleanup");

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.insert(s.authUsers).values([admin, xrAdmin, curator, owner, teammate].map(id => ({
    id, email: `${id}@example.test`, name: id === owner ? fixtureTitle : id,
  })));
  await db.insert(s.studioRoles).values([
    { userId: admin, role: "platform_super_admin" },
    { userId: xrAdmin, role: "xr_admin" },
    { userId: curator, role: "xr_curator" },
  ]);
});
afterAll(() => client.end());

test("staff without the super administrator role cannot inspect or submit cleanup commands", async () => {
  for (const actor of [xrAdmin, curator, owner]) {
    await expect(launchCleanupDashboard(db, actor)).rejects.toMatchObject({ status: 403 });
    for (const action of ["preview", "remove", "undo"]) {
      expect((await send(actor, { action })).status).toBe(403);
    }
  }
});

test("preview, retire and undo use the same effects across public loaders and API routes", async () => {
  const [profile, other] = await db.insert(s.studentProfiles).values([owner, teammate].map(ownerUserId => ({
    ownerUserId, publicationStatus: "published" as const, headline: "XR portfolio", program: "Computer Science", studentStatus: "current" as const,
  }))).returning();
  await db.insert(s.studentAffiliations).values([owner, teammate].map(userId => ({
    userId, institutionalEmail: `${userId}@algomau.ca`, verifiedAt: new Date(),
  })));
  await db.insert(s.students).values({
    id: "imported-cleanup", name: "Imported grading identity", headline: "XR", program: "Computer Science", status: "current", profileStatus: "published",
  });
  await db.insert(s.legacyIdentityMap).values({
    entityType: "students", legacyId: "LS01", internalId: "imported-cleanup", sourceDigest: "grading",
  });
  const [company] = await db.insert(s.partnerCompanies).values({
    status: "published", content: { name: "Sample cleanup partner", description: "", website: "", sector: "", location: "" },
  }).returning();
  const [collaboration] = await db.insert(s.partnerCollaborations).values({
    companyId: company.id,
    content: { companyId: company.id, title: "Collaboration seed", description: "", outcome: "", year: null,
      date: null, status: "past", visibility: "public", projectIds: [], participantIds: [] },
  }).returning();
  await db.insert(s.partnerEvents).values({
    actorUserId: admin, action: "r4_fixture_seed", subjectId: "seed-id", snapshot: { collaborationId: collaboration.id },
  });
  const solo = "cleanup-solo";
  const shared = "cleanup-shared";
  const managed = "cleanup-managed";
  const retained = "cleanup-retained";
  await db.transaction(async tx => {
    await tx.insert(s.projects).values([
      { id: solo, title: solo, description: "Fixture work", domain: "XR", publicationStatus: "published",
        showcaseFeatured: true, origin: "student", maintainerUserId: owner },
      { id: shared, title: shared, description: "Fixture work", domain: "XR", publicationStatus: "published", showcaseFeatured: true },
      { id: managed, title: "Demo Curated Project", description: "Fixture work", domain: "XR", publicationStatus: "published",
        showcaseFeatured: true, origin: "admin", managementMode: "ADMIN_MANAGED" },
      { id: retained, title: "Current curated work", description: "Fixture work", domain: "XR", publicationStatus: "published",
        origin: "admin", managementMode: "ADMIN_MANAGED" },
    ]);
    await tx.insert(s.adminProjectDetails).values([
      { projectId: managed, createdBy: admin, lifecycle: "published", content: { ...emptyContent, title: "Demo Curated Project", featured: true } },
      { projectId: retained, createdBy: admin, lifecycle: "published", content: { ...emptyContent, title: "Current curated work", credits: [
        { profileId: profile.id, name: fixtureTitle, role: "Direct credit", statement: "" },
        { profileId: "", name: fixtureTitle, role: "Resolved credit", statement: "" },
        { profileId: other.id, name: "Remaining contributor", role: "Developer", statement: "" },
      ] } },
    ]);
    await tx.insert(s.adminCreditLinks).values([profile, other].map(p => ({ projectId: retained, profileId: p.id })));
    await tx.insert(s.adminCreditEmails).values({ projectId: retained, institutionalEmail: `${owner}@algomau.ca`,
      creditIndex: 1, displayName: fixtureTitle, role: "Resolved credit", statement: "", createdBy: admin });
    await tx.insert(s.studioSubmissions).values({ projectId: solo, submittedBy: owner, title: "Fixture Studio approval",
      summary: "Fixture summary", state: "approved", acceptedVersion: 1, acceptedBy: owner, acceptedProjectVersion: 1, published: true });
  });
  await db.insert(s.projectContributors).values({ projectId: solo, studentId: "imported-cleanup", role: "Developer", displayOrder: 0 });
  const [role] = await db.select().from(s.projectRoles).limit(1);
  const [member] = await db.insert(s.projectMemberships).values([profile, other].map(p => ({
    profileId: p.id, projectId: shared, proposedRoleId: role.id, state: "accepted" as const, invitedByUserId: admin, acceptedAt: new Date(),
  }))).returning();
  await db.insert(s.projectContributions).values({ membershipId: member.id, roleId: role.id, featured: true });
  const [person] = await db.insert(s.featuredPeople).values({ identityKey: randomUUID(), name: fixtureTitle, profileId: profile.id }).returning();
  const [story, mixed] = await db.insert(s.articles).values([
    { category: "student_success", title: "Cleanup story", slug: "cleanup-story", createdBy: admin, updatedBy: admin,
      authorDisplayName: "Staff", status: "published", publishedAt: new Date(), studentProfileId: profile.id, studentApprovedAt: new Date() },
    { category: "news", title: "Shared update", slug: "cleanup-shared-update", createdBy: admin, updatedBy: admin,
      authorDisplayName: "Staff", status: "published", publishedAt: new Date() },
  ]).returning();
  await db.insert(s.articleStudents).values([
    { articleId: mixed.id, featuredPersonId: person.id, name: fixtureTitle, consentSource: "Fixture consent", recordedBy: admin, displayOrder: 0 },
    { articleId: mixed.id, profileId: other.id, recordedBy: admin, displayOrder: 1 },
  ]);

  const initial = await launchCleanupDashboard(db, admin);
  const keyList = [`profile:${profile.id}`, "legacy:imported-cleanup", `company:${company.id}`, `project:${managed}`];
  expect(initial.candidates).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: keyList[0], suggested: false, reason: "Linked student account" }),
    expect.objectContaining({ key: keyList[1], suggested: true, reason: "Grading fixture identity" }),
    expect.objectContaining({ key: keyList[2], suggested: true }),
    expect.objectContaining({ key: keyList[3], suggested: false, reason: "Created by staff in the last 7 days" }),
    expect.objectContaining({ key: `collaboration:${collaboration.id}`, suggested: true, reason: "Collaboration seed audit" }),
  ]));
  const previewResponse = await send(admin, { action: "preview", keys: keyList });
  expect(previewResponse.status).toBe(200);
  const preview = await previewResponse.json();
  expect(preview.effects.map((item: { key: string }) => item.key).sort()).toEqual([
    ...keyList, `project:${solo}`, `article:${story.id}`, `collaboration:${collaboration.id}`, `feature:${member.id}`,
  ].sort());
  expect(await queryPublicProject(db, solo)).not.toBeNull();
  expect((await queryPublicProject(db, retained))?.contributors.filter(c => c.name === fixtureTitle)).toHaveLength(2);
  expect((await publicShowcases(db)).map(p => p.projectId)).toContain(solo);
  expect((await queryPublicProject(db, shared))?.contributors.map(c => c.studentId)).toContain(profile.id);
  expect(await publicArticle(db, story.slug)).not.toBeNull();
  expect((await loadHomepage(db)).homeStories.length).toBeGreaterThan(0);
  const command = { action: "remove", keys: keyList, token: preview.token, confirmation: "REMOVE" };
  expect((await send(admin, { ...command, confirmation: "remove" })).status).toBe(422);
  await db.update(s.projects).set({ showcaseFeatured: false }).where(eq(s.projects.id, solo));
  expect((await send(admin, command)).status).toBe(409);
  expect(await db.select().from(s.adminEvents)).toEqual([]);
  await db.update(s.projects).set({ showcaseFeatured: true }).where(eq(s.projects.id, solo));
  const refreshed = await (await send(admin, { action: "preview", keys: keyList })).json();
  const removed = await send(admin, { ...command, token: refreshed.token });
  expect(removed.status).toBe(200);
  const result = await removed.json();
  expect(result.effects).toEqual(refreshed.effects);
  const ledger = await db.select().from(s.adminEvents).where(eq(s.adminEvents.action, "launch_cleanup_retire"));
  expect(ledger).toHaveLength(preview.effects.length);
  expect(ledger).toEqual(expect.arrayContaining([expect.objectContaining({
    actorUserId: admin, snapshot: expect.objectContaining({
      batchId: result.batchId, change: expect.objectContaining({ key: `project:${managed}`,
        previous: expect.objectContaining({ status: "published", lifecycle: "published", adminFeatured: true }) }),
    }),
  })]));
  expect((await db.select().from(s.projectContributions).where(eq(s.projectContributions.membershipId, member.id)))[0].featured).toBe(false);
  expect((await db.select().from(s.adminProjectDetails).where(eq(s.adminProjectDetails.projectId, managed)))[0]).toMatchObject({ lifecycle: "unpublished", content: { featured: false } });
  expect((await loadHomepage(db)).projects.map(p => p.id).sort()).toEqual([retained, shared].sort());
  expect((await queryPublicProject(db, retained))?.contributors.map(c => c.name)).toEqual(["Remaining contributor"]);
  expect((await publicShowcases(db)).map(p => p.projectId)).not.toContain(solo);
  expect((await loadHomepage(db)).homeStories).toEqual([]);
  expect((await loadHomepage(db)).partners).toEqual([]);
  expect(featuredProjects(await listPublicProjects(db)).map(p => p.id)).toEqual([shared]);
  expect((await queryPublicProjectDirectory(db, { q: "cleanup", domain: "", managed: "", page: 1 })).items.map(p => p.id)).toEqual([shared]);
  expect((await worldShowcase(db)).map(p => p.id)).toEqual([shared]);
  expect(JSON.stringify(await worldUpdates(db))).not.toContain(story.slug);
  expect(await publicCompanies(db)).toEqual([]);
  expect(await publicPartner(db, company.id)).toBeNull();
  expect((await publicArticles(db)).map(a => a.slug)).toEqual([mixed.slug]);
  expect((await publicArticle(db, mixed.slug))?.taggedStudents?.map(p => p.id)).toEqual([other.id]);
  expect((await queryPublicProject(db, shared))?.contributors.map(c => c.studentId)).not.toContain(profile.id);
  const urls = (await sitemap()).map(item => item.url);
  for (const path of [`/students/${profile.id}`, "/students/imported-cleanup", `/projects/${solo}`, `/projects/${managed}`, `/updates/${story.slug}`]) {
    expect(urls.some(url => url.endsWith(path))).toBe(false);
  }
  expect((await getStudent(request("/"), { params: Promise.resolve({ studentId: profile.id }) })).status).toBe(404);
  expect((await getProject(request("/"), { params: Promise.resolve({ projectId: solo }) })).status).toBe(404);
  expect(JSON.stringify(await (await getTalent(request("/api/v1/talent?q=grading"))).json())).not.toContain("imported-cleanup");

  const undo = await send(admin, { action: "undo", batchId: result.batchId });
  expect(undo.status).toBe(200);
  expect((await undo.json()).batchId).toBeNull();
  expect((await getStudent(request("/"), { params: Promise.resolve({ studentId: profile.id }) })).status).toBe(200);
  expect((await worldShowcase(db)).map(p => p.id)).toEqual(expect.arrayContaining([solo, shared, managed]));
  expect((await publicPartner(db, company.id))?.collaborations.map(c => c.id)).toEqual([collaboration.id]);
  expect(await publicArticle(db, story.slug)).not.toBeNull();
  expect((await publicShowcases(db)).map(p => p.projectId)).toContain(solo);
  expect((await queryPublicProject(db, retained))?.contributors.filter(c => c.name === fixtureTitle)).toHaveLength(2);
  expect((await publicArticle(db, mixed.slug))?.taggedStudents?.map(p => p.id)).toEqual([profile.id, other.id]);
  expect((await db.select().from(s.projectContributions).where(eq(s.projectContributions.membershipId, member.id)))[0].featured).toBe(true);
  expect((await send(admin, { action: "undo", batchId: result.batchId })).status).toBe(409);

  const undoConflictKeys = [`article:${story.id}`, `project:${solo}`];
  const secondPreview = await (await send(admin, { action: "preview", keys: undoConflictKeys })).json();
  const second = await (await send(admin, { ...command, keys: undoConflictKeys, token: secondPreview.token })).json();
  await db.update(s.projects).set({ description: "Edited after cleanup" }).where(eq(s.projects.id, solo));
  expect((await send(admin, { action: "undo", batchId: second.batchId })).status).toBe(409);
  expect(await publicArticle(db, story.slug)).toBeNull();
  expect(await queryPublicProject(db, solo)).toBeNull();
});
