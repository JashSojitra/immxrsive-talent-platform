import "server-only";
import { and, desc, eq, inArray, sql, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { adminProjectDetails, authUsers, projectDemoSettings, projectDemoTrustEvents, projectMedia, projects } from "@/db/schema";
import { mayTrustDemo, type DisplayMode } from "./evidence-url";
import { applicationOrigin, isDemoTrusted, queryDemoPresentation, type DemoPresentation } from "./demo-presentation";
export { applicationOrigin, isDemoTrusted, queryDemoPresentation, type DemoPresentation };
import { ProjectError } from "./service";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Reader = Pick<Database, "select">;

/** The single URL a project frames: the student playable link or the admin live URL. */
export async function currentDemoUrl(db: Reader, projectId: string): Promise<string | null> {
  const [project] = await db.select({ origin: projects.origin }).from(projects).where(and(eq(projects.id, projectId), isNull(projects.deletedAt))).limit(1);
  if (!project) return null;
  if (project.origin === "admin") {
    const [d] = await db.select({ content: adminProjectDetails.content }).from(adminProjectDetails).where(eq(adminProjectDetails.projectId, projectId)).limit(1);
    return d?.content.liveUrl || null;
  }
  const [media] = await db.select({ url: projectMedia.url }).from(projectMedia).where(and(eq(projectMedia.projectId, projectId), eq(projectMedia.kind, "playable"))).limit(1);
  return media?.url ?? null;
}

/**
 * Trust follows the URL staff reviewed. When a save changes or removes that URL, trust
 * is cleared in the same transaction and the reset is recorded against the editor.
 */
export async function reconcileDemoTrust(tx: Tx, projectId: string, actorUserId: string) {
  const [settings] = await tx.select().from(projectDemoSettings).where(eq(projectDemoSettings.projectId, projectId)).for("update");
  if (!settings?.trustedUrl) return;
  if (await currentDemoUrl(tx, projectId) === settings.trustedUrl) return;
  await tx.update(projectDemoSettings).set({ trustedUrl: null, trustedBy: null, trustedAt: null }).where(eq(projectDemoSettings.projectId, projectId));
  await tx.insert(projectDemoTrustEvents).values({ projectId, actorUserId, action: "auto_reset", demoUrl: settings.trustedUrl, note: "Demo URL changed; full player access was removed automatically." });
}

/** Persists the maintainer's display mode, then re-checks trust against the saved URL. */
export async function saveStudentDemo(tx: Tx, projectId: string, actorUserId: string, displayMode: DisplayMode | undefined) {
  if (displayMode) await tx.insert(projectDemoSettings).values({ projectId, displayMode })
    .onConflictDoUpdate({ target: projectDemoSettings.projectId, set: { displayMode } });
  await reconcileDemoTrust(tx, projectId, actorUserId);
}

export const demoTrustCommandSchema = z.object({
  projectId: z.string().min(1).max(80),
  trusted: z.boolean(),
  // The URL the staff member reviewed. A save that changed it in the meantime is a conflict.
  expectedUrl: z.string().max(2048),
  note: z.string().trim().min(1, "Record why this change is being made.").max(2000),
}).strict();

export async function setDemoTrust(db: Database, actorUserId: string, raw: unknown, appOrigin: string | null, lockStaff: (tx: Tx, actor: string, write?: boolean) => Promise<unknown>) {
  const command = demoTrustCommandSchema.parse(raw);
  return db.transaction(async tx => {
    await lockStaff(tx, actorUserId, true);
    const [project] = await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.id, command.projectId), isNull(projects.deletedAt))).for("update");
    if (!project) throw new ProjectError("NOT_FOUND", 404, "Project unavailable.");
    const url = await currentDemoUrl(tx, project.id);
    if (!url || url !== command.expectedUrl) throw new ProjectError("EDIT_CONFLICT", 409, "The demo URL changed since this page loaded. Reload and review the new URL first.");
    if (command.trusted && (!appOrigin || !mayTrustDemo(url, appOrigin))) throw new ProjectError("UNTRUSTABLE_URL", 422, "Only a public HTTPS site on another origin can use the full player. ImmXrsive pages and course fixtures always use the standard player.");
    const [current] = await tx.select().from(projectDemoSettings).where(eq(projectDemoSettings.projectId, project.id)).for("update");
    if (Boolean(current?.trustedUrl === url) === command.trusted) return { trusted: command.trusted, changed: false };
    const trust = command.trusted ? { trustedUrl: url, trustedBy: actorUserId, trustedAt: new Date() } : { trustedUrl: null, trustedBy: null, trustedAt: null };
    await tx.insert(projectDemoSettings).values({ projectId: project.id, ...trust }).onConflictDoUpdate({ target: projectDemoSettings.projectId, set: trust });
    await tx.insert(projectDemoTrustEvents).values({ projectId: project.id, actorUserId, action: command.trusted ? "granted" : "revoked", demoUrl: url, note: command.note });
    return { trusted: command.trusted, changed: true };
  });
}

export type DemoTrustRow = { projectId: string; title: string; origin: string; published: boolean; url: string; trusted: boolean; trustable: boolean; events: Array<{ action: string; note: string; demoUrl: string; actor: string; createdAt: Date }> };
/** Staff review list: every project that frames a URL, newest activity first. */
export async function listDemoTrust(db: Database, actorUserId: string, appOrigin: string | null, lockStaff: (tx: Tx, actor: string, write?: boolean) => Promise<unknown>): Promise<DemoTrustRow[]> {
  return db.transaction(async tx => {
    await lockStaff(tx, actorUserId);
    const student = await tx.select({ projectId: projects.id, title: projects.title, origin: projects.origin, status: projects.publicationStatus, url: projectMedia.url })
      // Student drafts stay private to their maintainers; only published work is listed for review.
      .from(projectMedia).innerJoin(projects, eq(projects.id, projectMedia.projectId)).where(and(eq(projectMedia.kind, "playable"), isNull(projects.deletedAt), eq(projects.publicationStatus, "published")));
    const admin = await tx.select({ projectId: projects.id, title: projects.title, origin: projects.origin, status: projects.publicationStatus, url: sql<string>`${adminProjectDetails.content}->>'liveUrl'` })
      .from(adminProjectDetails).innerJoin(projects, eq(projects.id, adminProjectDetails.projectId)).where(sql`coalesce(${adminProjectDetails.content}->>'liveUrl', '') <> '' AND ${adminProjectDetails.lifecycle} <> 'archived'`);
    const rows = [...student, ...admin];
    if (!rows.length) return [];
    const ids = rows.map(r => r.projectId);
    const [settings, events] = await Promise.all([
      tx.select().from(projectDemoSettings).where(inArray(projectDemoSettings.projectId, ids)),
      tx.select({ projectId: projectDemoTrustEvents.projectId, action: projectDemoTrustEvents.action, note: projectDemoTrustEvents.note, demoUrl: projectDemoTrustEvents.demoUrl, actor: authUsers.name, createdAt: projectDemoTrustEvents.createdAt })
        .from(projectDemoTrustEvents).innerJoin(authUsers, eq(authUsers.id, projectDemoTrustEvents.actorUserId))
        .where(inArray(projectDemoTrustEvents.projectId, ids)).orderBy(desc(projectDemoTrustEvents.createdAt)),
    ]);
    const trustedUrl = new Map(settings.map(s => [s.projectId, s.trustedUrl]));
    return rows.map(r => ({
      projectId: r.projectId, title: r.title, origin: r.origin, published: r.status === "published", url: r.url,
      trusted: trustedUrl.get(r.projectId) === r.url, trustable: Boolean(appOrigin && mayTrustDemo(r.url, appOrigin)),
      events: events.filter(e => e.projectId === r.projectId).slice(0, 5).map(e => ({ action: e.action, note: e.note, demoUrl: e.demoUrl, actor: e.actor, createdAt: e.createdAt })),
    })).sort((a, b) => (b.events[0]?.createdAt.getTime() ?? 0) - (a.events[0]?.createdAt.getTime() ?? 0) || a.title.localeCompare(b.title));
  });
}
