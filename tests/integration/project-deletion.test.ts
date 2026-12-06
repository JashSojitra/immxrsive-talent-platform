import "./setup";
import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { beforeAll, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { GET as publicProject } from "@/app/api/v1/projects/[projectId]/route";
import ProjectPage from "@/app/projects/[projectId]/page";
import sitemap from "@/app/sitemap";
import { emptyContent } from "@/admin/policy";
import { adminCreate } from "@/admin/service";
import { createAdminHandler } from "@/admin/http";
import { AuthenticationRequiredError } from "@/auth/server";
import { queryPublicStudentProfile } from "@/db/queries/student-profile";
import { getRuntimeDatabase } from "@/db/runtime";
import * as schema from "@/db/schema";
import { createProjectHandlers } from "@/projects/http";
import { featuredProjects, listPublicProjects, queryPublicProjectDirectory } from "@/projects/public-directory";
import { createProject, inviteContributor, ProjectError, respondToInvitation } from "@/projects/service";

const origin = "http://localhost";
const title = "Solo XR project";
const users = { owner: randomUUID(), contributor: randomUUID(), outsider: randomUUID(), staff: randomUUID() };
const profiles: Record<string, string> = {};

function authorize(request: Request) {
  const id = request.headers.get("x-test-user");
  if (!id) throw new AuthenticationRequiredError();
  return Promise.resolve({ id });
}
const projectHandler = createProjectHandlers({
  database: getRuntimeDatabase, applicationOrigin: origin,
  authorize: async request => ({ user: await authorize(request) }),
});
const adminHandler = createAdminHandler({ database: getRuntimeDatabase, origin, authorize });

function request(path: string, actor: string, options: { method?: string; body?: unknown; origin?: string } = {}) {
  return new Request(origin + path, {
    method: options.method,
    headers: { "x-test-user": actor, Origin: options.origin ?? origin, "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function remove(id: string, actor = users.owner, body: unknown = { title }, requestOrigin = origin) {
  return projectHandler.delete(request(`/api/v1/student/projects/${id}`, actor,
    { method: "DELETE", body, origin: requestOrigin }), id);
}

function restore(id: string, deletedAt: Date, actor = users.staff, requestOrigin = origin) {
  return adminHandler(request(`/api/admin/projects/${id}/restore`, actor,
    { method: "POST", body: { deletedAt: deletedAt.toISOString() }, origin: requestOrigin }), "restore", id);
}

async function publishedProject() {
  const db = getRuntimeDatabase();
  const project = await createProject({
    db, actorUserId: users.owner, creatorRoleId: "xr-developer",
    draft: { title, description: "Student project evidence.", domain: "Training", projectStatus: "completed",
      projectDate: null, technologies: [], repositories: [], links: [], media: [] },
  });
  await db.update(schema.projects).set({ publicationStatus: "published", showcaseFeatured: true }).where(eq(schema.projects.id, project.id));
  return project;
}

beforeAll(async () => {
  const db = getRuntimeDatabase();
  await migrate(db, { migrationsFolder: "drizzle" });
  for (const [role, id] of Object.entries(users)) {
    await db.insert(schema.authUsers).values({ id, name: role, email: `${id}@example.test` });
    if (role === "staff") continue;
    await db.insert(schema.studentAffiliations).values({ userId: id, institutionalEmail: `${id}@algomau.ca`, verifiedAt: new Date() });
    const [profile] = await db.insert(schema.studentProfiles).values({ ownerUserId: id, publicationStatus: "published" }).returning();
    profiles[role] = profile.id;
  }
  await db.insert(schema.studioRoles).values({ userId: users.staff, role: "xr_admin" });
});

test("a verified maintainer can delete a solo project and staff can restore the same published record", async () => {
  const db = getRuntimeDatabase();
  const { id, version } = await publishedProject();
  const path = `/projects/${id}`;
  const context = { params: Promise.resolve({ projectId: id }) };
  const get = () => publicProject(request(`/api/v1${path}`, ""), context);
  const profile = () => queryPublicStudentProfile(db, profiles.owner);
  // The World showcase and homepage draw from the public directory, so a deleted project leaves both.
  const world = async () => (await listPublicProjects(db)).map(project => ({ href: `/projects/${project.id}` }));
  expect((await get()).status).toBe(200);
  expect((await profile())?.projects).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
  expect(await world()).toEqual(expect.arrayContaining([expect.objectContaining({ href: path })]));

  const response = await remove(id);
  expect(response.status).toBe(204);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const [deleted] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
  expect(deleted).toMatchObject({ deletedBy: users.owner, deletedAt: expect.any(Date), publicationStatus: "published", version });

  expect((await get()).status).toBe(404);
  await expect(ProjectPage(context)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect((await sitemap()).some(entry => entry.url.endsWith(path))).toBe(false);
  expect((await queryPublicProjectDirectory(db, { q: title, domain: "", managed: "", page: 1 })).items.map(p => p.id)).not.toContain(id);
  expect(featuredProjects(await listPublicProjects(db)).map(p => p.id)).not.toContain(id);
  expect((await profile())?.projects.map(p => p.id)).not.toContain(id);
  expect(await world()).not.toEqual(expect.arrayContaining([expect.objectContaining({ href: path })]));
  expect((await projectHandler.get(request("/student/projects", users.owner), id)).status).toBe(404);
  expect(await (await projectHandler.list(request("/student/projects", users.owner))).json()).toMatchObject({ projects: [] });

  const adminList = await adminHandler(request("/api/admin/projects", users.staff), "list");
  expect(await adminList.json()).toMatchObject({ projects: [expect.objectContaining({ id, lifecycle: "deleted" })] });
  expect((await restore(id, deleted.deletedAt!, users.owner)).status).toBe(403);
  expect((await restore(id, deleted.deletedAt!, users.staff, "https://elsewhere.example")).status).toBe(403);
  expect((await restore(id, deleted.deletedAt!)).status).toBe(200);
  expect((await get()).status).toBe(200);
  expect((await profile())?.projects).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
  const events = await db.select().from(schema.adminEvents).orderBy(asc(schema.adminEvents.createdAt));
  expect(events).toEqual([
    expect.objectContaining({ action: "project_deleted", actorUserId: users.owner, snapshot: expect.objectContaining({ projectId: id }) }),
    expect.objectContaining({ action: "project_restored", actorUserId: users.staff, snapshot: expect.objectContaining({ projectId: id, deletedBy: users.owner }) }),
  ]);
});

test("deletion rejects forged, anonymous, cross-site, non-maintainer and admin-managed requests", async () => {
  const db = getRuntimeDatabase();
  const { id } = await publishedProject();
  const pending = await inviteContributor({ db, actorUserId: users.owner, projectId: id, version: 1, profileId: profiles.contributor, roleId: "xr-developer" });
  await respondToInvitation({ db, actorUserId: users.contributor, membershipId: pending.id, version: 1, accept: true });

  expect((await remove(id, "" as never)).status).toBe(401);
  expect((await remove(id, users.contributor)).status).toBe(403);
  expect((await remove(id, users.outsider)).status).toBe(403);
  expect((await remove(id, users.owner, { title, actorUserId: users.outsider })).status).toBe(422);
  expect((await remove(id, users.owner, { title }, "https://elsewhere.example")).status).toBe(403);
  const { project: adminProject } = await adminCreate(db, users.staff, { ...emptyContent, title });
  expect((await remove(adminProject.id)).status).toBe(403);

  const blocked = await remove(id);
  expect(blocked.status).toBe(409);
  expect(await blocked.json()).toMatchObject({ error: { code: "ACCEPTED_CONTRIBUTORS", message: expect.stringContaining("Transfer maintenance") } });
  expect((await db.select().from(schema.projects).where(eq(schema.projects.id, id)))[0].deletedAt).toBeNull();
});

test("deletion requires the current title and restoration expires at 30 days", async () => {
  const db = getRuntimeDatabase();
  const { id } = await publishedProject();
  expect((await remove(id, users.owner, { title: "Old name" })).status).toBe(409);
  expect((await remove(id)).status).toBe(204);
  const expired = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  await db.update(schema.projects).set({ deletedAt: expired }).where(eq(schema.projects.id, id));
  const response = await restore(id, expired);
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ error: { code: "RESTORE_WINDOW_EXPIRED" } });
});

test("deletion and an overlapping invitation acceptance cannot both succeed", async () => {
  const db = getRuntimeDatabase();
  const { id } = await publishedProject();
  const pending = await inviteContributor({ db, actorUserId: users.owner, projectId: id, version: 1, profileId: profiles.contributor, roleId: "xr-developer" });
  const [deletion, acceptance] = await Promise.all([
    remove(id),
    respondToInvitation({ db, actorUserId: users.contributor, membershipId: pending.id, version: 1, accept: true })
      .then(member => member.state)
      .catch(error => {
        if (error instanceof ProjectError && error.code === "NOT_FOUND") return "project unavailable";
        throw error;
      }),
  ]);
  expect([[204, "project unavailable"], [409, "accepted"]]).toContainEqual([deletion.status, acceptance]);
});
