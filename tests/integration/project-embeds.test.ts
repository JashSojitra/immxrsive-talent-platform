import "./setup";
import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createDatabase, type Database } from "@/db/client";
import * as s from "@/db/schema";
import * as service from "@/projects/service";
import { adminCommand, adminCreate, adminDetail, lockStaff } from "@/admin/service";
import { emptyContent } from "@/admin/policy";
import { queryPublicProject } from "@/db/queries/project-detail";
import { listDemoTrust, setDemoTrust } from "@/projects/demo-trust";
import { createEmbedHandlers } from "@/projects/embed-http";

// Synthetic local-only records. Nothing here touches development or production data.
const origin = "https://immxrsive.example";
process.env.BETTER_AUTH_URL = origin;
const sync = "https://project-sync-phi-ebon.vercel.app/";
const canon = "https://canon-dna.vercel.app/";
const target = process.env.TEST_DATABASE_URL;
const suite = target ? describe : describe.skip;

suite("project demo embeds: display mode, staff trust and audit", () => {
  let db: Database; let close: () => Promise<void>;
  const [maintainer, otherStudent, unverified, admin, curator] = Array.from({ length: 5 }, () => randomUUID());
  const trust = (actor: string, body: object) => setDemoTrust(db, actor, body, origin, lockStaff);
  const events = (projectId: string) => db.select().from(s.projectDemoTrustEvents).where(eq(s.projectDemoTrustEvents.projectId, projectId)).orderBy(asc(s.projectDemoTrustEvents.createdAt));
  const draft = (url: string | null, displayMode?: string) => ({ title: `Embed QA ${randomUUID()}`, description: "Synthetic embed test project", domain: "Web", technologies: ["Next.js"],
    repositories: [{ url: `https://github.com/synthetic-org/embed-${randomUUID().slice(0, 8)}` }], ...(displayMode ? { displayMode } : {}),
    media: url ? [{ kind: "playable", url, label: "Live demo" }, { kind: "fallback_link", url: "https://example.com/write-up", label: "Write-up" }] : [] });
  async function studentProject(url: string | null, displayMode?: string) {
    const p = await service.createProject({ db, actorUserId: maintainer, draft: draft(url, displayMode), creatorRoleId: "xr-developer" });
    const published = await service.setProjectPublication({ db, actorUserId: maintainer, projectId: p.id, version: p.version, published: true });
    return published;
  }
  beforeAll(async () => {
    const connection = createDatabase(target!, 5); db = connection.db; close = () => connection.client.end();
    await migrate(db, { migrationsFolder: "drizzle" });
    await db.insert(s.projectRoles).values({ id: "xr-developer", name: "XR Developer", displayOrder: 1 }).onConflictDoNothing();
    for (const [id, name] of [[maintainer, "Synthetic Maintainer"], [otherStudent, "Synthetic Other"], [unverified, "Synthetic Unverified"], [admin, "Synthetic Admin"], [curator, "Synthetic Curator"]]) await db.insert(s.authUsers).values({ id, name, email: `${id}@example.test` });
    for (const id of [maintainer, otherStudent]) {
      await db.insert(s.studentAffiliations).values({ userId: id, institutionalEmail: `${id}@algomau.ca`, verifiedAt: new Date() });
      await db.insert(s.studentProfiles).values({ ownerUserId: id, publicationStatus: "unpublished", studentStatus: "current", headline: "Synthetic", biography: "Synthetic", program: "Computing" });
    }
    await db.insert(s.studioRoles).values([{ userId: admin, role: "xr_admin" }, { userId: curator, role: "xr_curator" }]);
  });
  afterAll(() => close());

  test("a student picks a display mode; legacy projects keep their previous behaviour", async () => {
    const external = await studentProject(sync, "external");
    expect((await service.getProjectEditorData({ db, actorUserId: maintainer, projectId: external.id })).draft.displayMode).toBe("external");
    expect((await queryPublicProject(db, external.id))?.demo).toEqual({ displayMode: "external", trusted: false, availability: "available", replacementUrl: null });
    const legacy = await studentProject(sync);
    expect((await queryPublicProject(db, legacy.id))?.demo).toEqual({ displayMode: "embed", trusted: false, availability: "available", replacementUrl: null });
    const none = await studentProject(null);
    expect((await queryPublicProject(db, none.id))?.demo?.displayMode).toBe("static");
    // An older client that omits the mode keeps the saved one.
    const editor = await service.getProjectEditorData({ db, actorUserId: maintainer, projectId: external.id });
    const withoutMode: Record<string, unknown> = { ...editor.draft }; delete withoutMode.displayMode;
    await service.updateProject({ db, actorUserId: maintainer, projectId: external.id, version: editor.project.version, draft: withoutMode });
    expect((await queryPublicProject(db, external.id))?.demo?.displayMode).toBe("external");
    await expect(service.createProject({ db, actorUserId: maintainer, draft: draft(sync, "fullscreen-iframe"), creatorRoleId: "xr-developer" })).rejects.toMatchObject({ status: 422 });
  });

  test("only XR admins can grant trust, for the exact reviewed URL, with an audited reason", async () => {
    const p = await studentProject(canon);
    for (const actor of [maintainer, otherStudent, curator, unverified]) await expect(trust(actor, { projectId: p.id, trusted: true, expectedUrl: canon, note: "Try" })).rejects.toMatchObject({ status: 403 });
    await expect(trust(admin, { projectId: p.id, trusted: true, expectedUrl: canon, note: "" })).rejects.toThrow();
    await expect(trust(admin, { projectId: p.id, trusted: true, expectedUrl: sync, note: "Stale review" })).rejects.toMatchObject({ status: 409, code: "EDIT_CONFLICT" });
    expect(await events(p.id)).toHaveLength(0);
    await expect(trust(admin, { projectId: p.id, trusted: true, expectedUrl: canon, note: "Reviewed: student-owned Vercel app, no auth" })).resolves.toEqual({ trusted: true, changed: true });
    await expect(trust(admin, { projectId: p.id, trusted: true, expectedUrl: canon, note: "Again" })).resolves.toEqual({ trusted: true, changed: false });
    expect((await queryPublicProject(db, p.id))?.demo?.trusted).toBe(true);
    expect((await service.getProjectEditorData({ db, actorUserId: maintainer, projectId: p.id })).demoTrusted).toBe(true);
    expect((await events(p.id)).map(e => [e.action, e.actorUserId, e.demoUrl, e.note])).toEqual([["granted", admin, canon, "Reviewed: student-owned Vercel app, no auth"]]);
    await trust(admin, { projectId: p.id, trusted: false, expectedUrl: canon, note: "Demo now needs sign-in" });
    expect((await queryPublicProject(db, p.id))?.demo?.trusted).toBe(false);
    expect((await events(p.id)).map(e => e.action)).toEqual(["granted", "revoked"]);
  });

  test("changing the demo URL resets trust automatically and records who changed it", async () => {
    const p = await studentProject(canon);
    await trust(admin, { projectId: p.id, trusted: true, expectedUrl: canon, note: "Reviewed" });
    let editor = await service.getProjectEditorData({ db, actorUserId: maintainer, projectId: p.id });
    // Saving other fields keeps trust.
    await service.updateProject({ db, actorUserId: maintainer, projectId: p.id, version: editor.project.version, draft: { ...editor.draft, title: `${editor.draft.title} (edited)` } });
    expect((await queryPublicProject(db, p.id))?.demo?.trusted).toBe(true);
    editor = await service.getProjectEditorData({ db, actorUserId: maintainer, projectId: p.id });
    const swapped = { ...editor.draft, media: editor.draft.media.map(m => m.kind === "playable" ? { ...m, url: "https://attacker-swap.example.com/" } : m) };
    await service.updateProject({ db, actorUserId: maintainer, projectId: p.id, version: editor.project.version, draft: swapped });
    expect((await queryPublicProject(db, p.id))?.demo?.trusted).toBe(false);
    const [settings] = await db.select().from(s.projectDemoSettings).where(eq(s.projectDemoSettings.projectId, p.id));
    expect(settings).toMatchObject({ trustedUrl: null, trustedBy: null, trustedAt: null });
    expect((await events(p.id)).map(e => [e.action, e.actorUserId, e.demoUrl])).toEqual([["granted", admin, canon], ["auto_reset", maintainer, canon]]);
    // Restoring the old URL does not silently restore trust.
    editor = await service.getProjectEditorData({ db, actorUserId: maintainer, projectId: p.id });
    await service.updateProject({ db, actorUserId: maintainer, projectId: p.id, version: editor.project.version, draft: { ...editor.draft, media: editor.draft.media.map(m => m.kind === "playable" ? { ...m, url: canon } : m) } });
    expect((await queryPublicProject(db, p.id))?.demo?.trusted).toBe(false);
  });

  test("this origin and the course fixture can never be trusted", async () => {
    const fixture = await studentProject("/fixtures/r3/working_demo.html");
    await expect(trust(admin, { projectId: fixture.id, trusted: true, expectedUrl: "/fixtures/r3/working_demo.html", note: "No" })).rejects.toMatchObject({ status: 422, code: "UNTRUSTABLE_URL" });
    const own = await studentProject(`${origin}/projects/anything`);
    await expect(trust(admin, { projectId: own.id, trusted: true, expectedUrl: `${origin}/projects/anything`, note: "No" })).rejects.toMatchObject({ status: 422 });
    // Even a row written directly to the database never yields a trusted own-origin demo.
    await db.insert(s.projectDemoSettings).values({ projectId: own.id, trustedUrl: `${origin}/projects/anything`, trustedBy: admin, trustedAt: new Date() });
    expect((await queryPublicProject(db, own.id))?.demo?.trusted).toBe(false);
    const rows = await listDemoTrust(db, curator, origin, lockStaff);
    expect(rows.find(r => r.projectId === fixture.id)).toMatchObject({ trustable: false, trusted: false });
    expect(rows.find(r => r.projectId === own.id)).toMatchObject({ trustable: false });
    await expect(listDemoTrust(db, maintainer, origin, lockStaff)).rejects.toMatchObject({ status: 403 });
    // Private student drafts are never listed for staff review.
    const draftOnly = await service.createProject({ db, actorUserId: maintainer, draft: draft(sync), creatorRoleId: "xr-developer" });
    expect((await listDemoTrust(db, admin, origin, lockStaff)).some(r => r.projectId === draftOnly.id)).toBe(false);
  });

  test("staff-managed projects share trust and auto-reset on live URL changes", async () => {
    const content = { ...emptyContent, title: `Admin embed ${randomUUID()}`, summary: "S", description: "D", demoMode: "embed" as const, liveUrl: sync, fallbackText: "Fallback" };
    const { project } = await adminCreate(db, admin, content);
    await trust(admin, { projectId: project.id, trusted: true, expectedUrl: sync, note: "Reviewed admin copy" });
    let detail = await adminDetail(db, admin, project.id);
    await adminCommand(db, admin, project.id, { action: "publish", version: detail.project.version, content });
    expect((await queryPublicProject(db, project.id))?.demo?.trusted).toBe(true);
    detail = await adminDetail(db, admin, project.id);
    await adminCommand(db, admin, project.id, { action: "save", version: detail.project.version, content: { ...content, liveUrl: canon } });
    expect((await queryPublicProject(db, project.id))?.demo?.trusted).toBe(false);
    expect((await events(project.id)).map(e => e.action)).toEqual(["granted", "auto_reset"]);
    const listed = (await listDemoTrust(db, admin, origin, lockStaff)).find(r => r.projectId === project.id);
    expect(listed).toMatchObject({ origin: "admin", url: canon, trusted: false, trustable: true });
  });

  test("embed check: verified students and staff only, tier disclosed only to editors, rate limited", async () => {
    const p = await studentProject(canon);
    await trust(admin, { projectId: p.id, trusted: true, expectedUrl: canon, note: "Reviewed" });
    const check = vi.fn(async () => ({ outcome: "embeddable" as const, finalUrl: canon, status: 200 }));
    const handlers = createEmbedHandlers({ authorize: async (r: Request) => ({ id: r.headers.get("x-test-user")! }), database: () => db, origin, check });
    const call = (user: string, body: object) => handlers.check(new Request(`${origin}/api/v1/embed-check`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "x-test-user": user }, body: JSON.stringify(body) }));
    expect((await call(unverified, { url: canon })).status).toBe(403);
    expect(check).not.toHaveBeenCalled();
    expect(await (await call(maintainer, { url: canon, projectId: p.id })).json()).toMatchObject({ outcome: "embeddable", tier: "trusted" });
    expect(await (await call(otherStudent, { url: canon, projectId: p.id })).json()).toMatchObject({ tier: "standard" });
    expect(await (await call(curator, { url: canon, projectId: p.id })).json()).toMatchObject({ tier: "trusted" });
    expect(await (await call(maintainer, { url: sync, projectId: p.id })).json()).toMatchObject({ tier: "standard" });
    const crossSite = await handlers.check(new Request(`${origin}/api/v1/embed-check`, { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json", "x-test-user": maintainer }, body: JSON.stringify({ url: canon }) }));
    expect(crossSite.status).toBe(403);
    let limited = 0; for (let i = 0; i < 25; i++) if ((await call(otherStudent, { url: canon })).status === 429) limited++;
    expect(limited).toBeGreaterThan(0);
  });
});
