import "./setup";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createDatabase, type Database } from "@/db/client";
import { authUsers, projects, projectTechnologies, studioRoles } from "@/db/schema";
import { adminCommand, adminCreate, adminDetail, adminList, setProjectShowcase } from "@/admin/service";
import { emptyContent } from "@/admin/policy";
import { worldShowcase } from "@/updates/world";
import { featuredProjects, listPublicProjects } from "@/projects/public-directory";
let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  const connection = createDatabase(process.env.TEST_DATABASE_URL!);
  db = connection.db;
  close = () => connection.client.end();
  await migrate(db, { migrationsFolder: "drizzle" });
});
afterAll(async () => close?.());

test("public directory includes only published student work and preserves its technology ordering", async () => {
  const publicId = randomUUID();
  const privateId = randomUUID();
  await db.insert(projects).values([
    { id: publicId, title: "Published student work", description: "Public evidence", domain: "XR", publicationStatus: "published" },
    { id: privateId, title: "Private work", description: "Private draft", domain: "XR" },
  ]);
  await db.insert(projectTechnologies).values([
    { projectId: publicId, technologyName: "Unity", displayOrder: 1 },
    { projectId: publicId, technologyName: "OpenXR", displayOrder: 0 },
    { projectId: privateId, technologyName: "Private technology", displayOrder: 0 },
  ]);
  const rows = await listPublicProjects(db);
  expect(rows.find(row => row.id === publicId)?.technologies).toEqual(["OpenXR", "Unity"]);
  expect(rows.some(row => row.id === privateId)).toBe(false);
  expect(JSON.stringify(rows)).not.toContain("Private technology");
});

test("staff-curated projects enter and leave discovery with their publication lifecycle", async () => {
  const staffId = randomUUID();
  await db.insert(authUsers).values({ id: staffId, name: "Synthetic curator", email: `${staffId}@example.test` });
  await db.insert(studioRoles).values({ userId: staffId, role: "xr_admin" });
  const content = { ...emptyContent, title: "Synthetic staff collection", summary: "Public summary", description: "Published curated work", technologies: ["WebXR", "Three.js"], thumbnail: "https://example.org/approved-project.jpg", thumbnailAlt: "Test-only approved thumbnail", gallery: [{ url: "https://example.org/approved-gallery.jpg", alt: "Test-only published gallery" }], fallbackText: "A descriptive alternative to the experience." };
  const { project } = await adminCreate(db, staffId, content);
  expect((await listPublicProjects(db)).some(row => row.id === project.id)).toBe(false);
  const act = async (action: "publish" | "unpublish" | "archive") => {
    const current = await adminDetail(db, staffId, project.id);
    await adminCommand(db, staffId, project.id, { action, version: current.project.version });
  };
  await act("publish");
  expect((await listPublicProjects(db)).find(row => row.id === project.id)).toMatchObject({ managementMode: "ADMIN_MANAGED", technologies: ["WebXR", "Three.js"], media: [] });
  await act("unpublish");
  expect((await listPublicProjects(db)).some(row => row.id === project.id)).toBe(false);
  await act("publish");
  await act("archive");
  expect((await listPublicProjects(db)).some(row => row.id === project.id)).toBe(false);
});

test("staff can feature published projects across ownership modes without changing the full directory", async () => {
  const staff = randomUUID();
  const student = randomUUID();
  await db.insert(authUsers).values([
    { id: staff, name: "Showcase curator", email: staff + "@example.test" },
    { id: student, name: "Student maintainer", email: student + "@example.test" },
  ]);
  await db.insert(studioRoles).values({ userId: staff, role: "xr_admin" });
  const studentProject = { title: "Student portfolio project", description: "Public evidence", domain: "XR", origin: "student" as const, maintainerUserId: student };
  const studentProjectId = randomUUID(), unfeaturedId = randomUUID(), draftId = randomUUID();
  await db.insert(projects).values([
    { ...studentProject, id: studentProjectId, publicationStatus: "published" },
    { ...studentProject, id: unfeaturedId, publicationStatus: "published" },
    { ...studentProject, id: draftId },
  ]);
  const { project: managed } = await adminCreate(db, staff, { ...emptyContent, title: "Staff portfolio project", summary: "Public summary", description: "Public evidence", fallbackText: "Studio evidence." });
  await adminCommand(db, staff, managed.id, { action: "publish", version: 1 });
  expect(featuredProjects(await listPublicProjects(db))).toEqual([]);
  expect(await worldShowcase(db)).toEqual([]);

  const command = { featured: true, displayOrder: 10, version: 1, previous: { featured: false, displayOrder: 0 } };
  await expect(setProjectShowcase(db, student, studentProjectId, command)).rejects.toMatchObject({ status: 403 });
  await setProjectShowcase(db, staff, studentProjectId, command);
  await setProjectShowcase(db, staff, draftId, { ...command, displayOrder: 0 });
  await setProjectShowcase(db, staff, managed.id, { ...command, displayOrder: 5, version: 2 });
  expect((await adminDetail(db, staff, managed.id)).detail.content).toMatchObject({ featured: true, displayOrder: 5 });
  const listed = await adminList(db, staff, true);
  expect(listed.projects.find(row => row.id === studentProjectId)).toMatchObject({ featured: true, displayOrder: 10 });
  expect(featuredProjects(await listPublicProjects(db)).map(row => row.id)).toEqual([managed.id, studentProjectId]);
  await expect(setProjectShowcase(db, staff, studentProjectId, command)).rejects.toMatchObject({ status: 409 });
  await setProjectShowcase(db, staff, studentProjectId, { ...command, displayOrder: 1, previous: { featured: true, displayOrder: 10 } });
  expect(featuredProjects(await listPublicProjects(db)).map(row => row.id)).toEqual([studentProjectId, managed.id]);
  await setProjectShowcase(db, staff, studentProjectId, { ...command, featured: false, previous: { featured: true, displayOrder: 1 } });
  expect(featuredProjects(await listPublicProjects(db)).map(row => row.id)).toEqual([managed.id]);
  expect((await listPublicProjects(db)).map(row => row.id)).toEqual(expect.arrayContaining([studentProjectId, unfeaturedId, managed.id]));

  const additional = [20, 3, 8, 7].map(showcaseDisplayOrder => ({
    ...studentProject, id: randomUUID(), description: "Public work ".repeat(30),
    publicationStatus: "published" as const, showcaseFeatured: true, showcaseDisplayOrder,
  }));
  await db.insert(projects).values(additional);
  const exhibits = await worldShowcase(db);
  expect(exhibits.map(row => row.id)).toEqual([additional[1].id, managed.id, additional[3].id, additional[2].id]);
  expect(exhibits.map(row => row.id)).toEqual(featuredProjects(await listPublicProjects(db)).slice(0, 4).map(row => row.id));
  expect(exhibits[0]).toMatchObject({ title: studentProject.title, domain: "XR", tags: [], thumbnail: null });
  expect(exhibits[0].summary.length).toBeLessThanOrEqual(240);
});
