import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { adminEvents } from "@/db/schema";
import { fail, lockStaff } from "./service";
import { cleanupCandidates, cleanupInventory } from "./launch-cleanup-inventory";
import { canLaunchCleanup, type CleanupEffect, type CleanupKind } from "./launch-cleanup-policy";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Change = CleanupEffect & { id: string; revision: string; previous: Record<string, unknown> };
type Receipt = { batchId: string; change: Change; retiredRevision: string };
const retireAction = "launch_cleanup_retire";
const undoAction = "launch_cleanup_undo";

const keys = z.array(z.string().min(1).max(400)).min(1).max(10000);
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), keys }).strict(),
  z.object({ action: z.literal("remove"), keys, token: z.string().regex(/^[a-f0-9]{64}$/), confirmation: z.literal("REMOVE") }).strict(),
  z.object({ action: z.literal("undo"), batchId: z.uuid() }).strict(),
]);

async function requireSuperAdmin(tx: Tx, actor: string) {
  if (!canLaunchCleanup(await lockStaff(tx, actor))) {
    fail("FORBIDDEN", 403, "Launch cleanup requires platform super administrator access.");
  }
}

async function latestBatch(tx: Tx) {
  const [event] = await tx.select({
    action: adminEvents.action,
    batchId: sql<string>`${adminEvents.snapshot}->>'batchId'`,
  }).from(adminEvents).where(sql`${adminEvents.action} IN (${retireAction}, ${undoAction})`)
    .orderBy(desc(adminEvents.createdAt), desc(adminEvents.id)).limit(1);
  return event?.action === retireAction ? event.batchId : null;
}

async function dashboard(tx: Tx) {
  const rows = await cleanupInventory(tx);
  return { candidates: await cleanupCandidates(tx, rows), batchId: await latestBatch(tx) };
}

export async function launchCleanupDashboard(db: Database, actor: string) {
  return db.transaction(async tx => {
    await requireSuperAdmin(tx, actor);
    return dashboard(tx);
  }, { isolationLevel: "repeatable read" });
}

const removalEffects: Record<Exclude<CleanupKind, "feature">, string> = {
  legacy: "Retire profile and remove public project credits",
  profile: "Retire profile and remove public project credits",
  project: "Unpublish project and clear showcase featured flags",
  company: "Move company to draft and hide its public relationships",
  collaboration: "Set collaboration visibility to private",
  article: "Move story or update to draft",
};

async function plan(tx: Tx, selection: string[]) {
  const rows = await cleanupInventory(tx);
  const keyFor = (row: { kind: string; id: string }) => `${row.kind}:${row.id}`;
  const byKey = new Map(rows.map(row => [keyFor(row), row]));
  const selected = new Set(selection);
  if ([...selected].some(key => !byKey.has(key))) fail("CLEANUP_CHANGED", 409, "The selection changed. Reload and preview the current records.");
  const studentKeys = [...selected].filter(key => key.startsWith("legacy:") || key.startsWith("profile:"));
  const selectedCompanies = [...selected].filter(key => key.startsWith("company:")).map(key => key.slice("company:".length));
  const related = await tx.execute<{ kind: "project" | "article" | "collaboration"; id: string }>(sql`
    WITH members AS (
      SELECT c.project_id, 'legacy:' || s.id AS student, s.retired_at
      FROM project_contributors c JOIN students s ON c.student_id = s.id
      WHERE s.merged_into_id IS NULL
      UNION
      SELECT m.project_id, 'profile:' || p.id, p.retired_at
      FROM project_memberships m JOIN student_profiles p ON p.id = m.profile_id WHERE m.state = 'accepted'
      UNION
      SELECT l.project_id, 'profile:' || p.id, p.retired_at
      FROM admin_credit_links l JOIN student_profiles p ON p.id = l.profile_id
      UNION
      SELECT l.project_id, 'profile:' || p.id, p.retired_at
      FROM admin_credit_emails l
      JOIN student_affiliations a ON a.institutional_email = l.institutional_email AND a.status = 'verified'
      JOIN student_profiles p ON p.owner_user_id = a.user_id
      UNION
      SELECT w.id, 'profile:' || p.id, p.retired_at
      FROM projects w JOIN student_profiles p ON p.owner_user_id = w.maintainer_user_id
      UNION
      SELECT w.id, 'legacy:' || s.id, s.retired_at
      FROM projects w JOIN legacy_student_import l ON l.owner_user_id = w.maintainer_user_id
      JOIN students s ON s.id = l.student_id WHERE s.merged_into_id IS NULL
    ), subjects AS (
      SELECT a.id AS article_id, coalesce(a.student_profile_id, p.profile_id) AS profile_id
      FROM articles a LEFT JOIN featured_people p ON p.id = a.featured_person_id
      WHERE a.student_profile_id IS NOT NULL OR a.featured_person_id IS NOT NULL OR a.featured_person_name <> ''
      UNION
      SELECT t.article_id, coalesce(t.profile_id, p.profile_id)
      FROM article_students t LEFT JOIN featured_people p ON p.id = t.featured_person_id
    )
    SELECT 'project' AS kind, project_id AS id FROM members GROUP BY project_id
    HAVING bool_or(student = ANY(${sql.param(studentKeys)}::text[]))
      AND bool_and(retired_at IS NOT NULL OR student = ANY(${sql.param(studentKeys)}::text[]))
    UNION ALL
    SELECT 'article', s.article_id::text FROM subjects s LEFT JOIN student_profiles p ON p.id = s.profile_id
    GROUP BY s.article_id
    HAVING bool_or('profile:' || p.id = ANY(${sql.param(studentKeys)}::text[]))
      AND bool_and(p.id IS NOT NULL AND (p.retired_at IS NOT NULL OR 'profile:' || p.id = ANY(${sql.param(studentKeys)}::text[])))
    UNION ALL
    SELECT 'collaboration', id::text FROM partner_collaborations WHERE company_id::text = ANY(${sql.param(selectedCompanies)}::text[])
  `);
  const relatedKeys = new Set(related.map(keyFor));
  const targets = rows.filter(row => selected.has(keyFor(row)) || relatedKeys.has(keyFor(row)));
  const projectIds = targets.filter(row => row.kind === "project").map(row => row.id);
  const features = await tx.execute<{ id: string; title: string; revision: string }>(sql`
    SELECT c.membership_id::text AS id, concat(u.name, ' · ', p.title) AS title, c.xmin::text AS revision
    FROM project_contributions c JOIN project_memberships m ON m.id = c.membership_id
    JOIN projects p ON p.id = m.project_id JOIN student_profiles s ON s.id = m.profile_id
    JOIN auth_users u ON u.id = s.owner_user_id
    WHERE c.featured AND (m.project_id = ANY(${sql.param(projectIds)}::text[]) OR 'profile:' || m.profile_id = ANY(${sql.param(studentKeys)}::text[]))
    ORDER BY c.membership_id
  `);
  const changes: Change[] = targets.map(row => {
    const key = keyFor(row);
    const why = selected.has(key) ? "" : row.kind === "collaboration" ? " (company selected)" : " (all linked members or subjects retired)";
    return { key, kind: row.kind, id: row.id, title: row.title,
      revision: row.revision, previous: row.previous, effect: removalEffects[row.kind] + why };
  });
  changes.push(...features.map(row => ({
    ...row, key: `feature:${row.id}`, kind: "feature" as const,
    previous: { featured: true }, effect: "Clear featured contribution flag",
  })));
  const token = createHash("sha256").update(JSON.stringify(changes)).digest("hex");
  return { token, changes };
}

async function apply(tx: Tx, change: Change, restoring: boolean, revision: string) {
  const { id, kind, previous } = change;
  const old = sql`${JSON.stringify(previous)}::jsonb`;
  const status = sql`(${old}->>'status')`;
  const retiredAt = restoring ? sql`(${old}->>'retiredAt')::timestamptz` : sql`coalesce(retired_at, now())`;
  const publicCredit = restoring ? sql`(${old}->>'publicCredit')::boolean` : sql`false`;
  const guard = sql`xmin::text = ${revision}`;
  const returning = sql`returning xmin::text as revision`;
  let update: SQL;
  switch (kind) {
    case "legacy":
      update = sql`UPDATE students SET profile_status = ${restoring ? status : "unpublished"}::profile_status,
        retired_at = ${retiredAt}, retired_with_public_credit = ${publicCredit},
        publication_managed_locally = ${restoring ? sql`(${old}->>'managed')::boolean` : sql`true`}
        WHERE id = ${id} AND ${guard} ${returning}`;
      break;
    case "profile":
      update = sql`UPDATE student_profiles SET publication_status = ${restoring ? status : "unpublished"}::profile_status,
        retired_at = ${retiredAt}, retired_with_public_credit = ${publicCredit}, updated_at = now()
        WHERE id = ${id} AND ${guard} ${returning}`;
      break;
    case "project":
      update = sql`UPDATE projects SET publication_status = ${restoring ? status : "unpublished"}::profile_status,
        showcase_featured = ${restoring ? sql`(${old}->>'featured')::boolean` : sql`false`},
        version = version + 1, updated_at = now() WHERE id = ${id} AND ${guard} ${returning}`;
      break;
    case "company":
      update = sql`UPDATE partner_companies SET status = ${restoring ? status : "draft"},
        version = version + 1, updated_at = now() WHERE id = ${id} AND ${guard} ${returning}`;
      break;
    case "collaboration":
      update = sql`UPDATE partner_collaborations SET
        content = jsonb_set(content, '{visibility}', to_jsonb(${restoring ? status : "private"}::text)),
        version = version + 1 WHERE id = ${id} AND ${guard} ${returning}`;
      break;
    case "article":
      update = sql`UPDATE articles SET status = ${restoring ? status : "draft"}::article_status,
        version = version + 1, updated_at = now() WHERE id = ${id} AND ${guard} ${returning}`;
      break;
    case "feature":
      update = sql`UPDATE project_contributions SET featured = ${restoring},
        version = version + 1, updated_at = now() WHERE membership_id = ${id} AND ${guard} ${returning}`;
      break;
  }

  const [saved] = await tx.execute<{ revision: string }>(update);
  if (!saved) fail("CLEANUP_CHANGED", 409, "A record changed. Reload before trying again. No records were changed by this attempt.");

  if (kind === "project" && previous.lifecycle != null) {
    await tx.execute(sql`UPDATE admin_project_details
      SET lifecycle = ${restoring ? sql`${old}->>'lifecycle'` : "unpublished"},
        content = jsonb_set(content, '{featured}', ${restoring ? sql`coalesce(${old}->'adminFeatured', 'false'::jsonb)` : sql`'false'::jsonb`})
      WHERE project_id = ${id}`);
  }
  // Cleanup changes project publication and curation, so projects get a fresh
  // revision. Rebind unchanged prior Studio approval to the restored revision.
  if (kind === "project" && restoring && typeof previous.studioRevision === "string") {
    const [studio] = await tx.execute(sql`UPDATE studio_submissions
      SET accepted_project_version = (SELECT version FROM projects WHERE id = ${id}),
        version = version + 1, updated_at = now()
      WHERE project_id = ${id} AND xmin::text = ${previous.studioRevision} RETURNING project_id`);
    if (!studio) fail("CLEANUP_CHANGED", 409, "An associated Studio submission changed. No records were restored.");
  }
  return saved.revision;
}

function effects(changes: Change[]): CleanupEffect[] {
  return changes.map(({ key, kind, title, effect }) => ({ key, kind, title, effect }));
}

export async function launchCleanupCommand(db: Database, actor: string, raw: unknown) {
  try {
    return await db.transaction(async tx => {
      // Serialize cleanup with legacy import and with other cleanup commands.
      await tx.execute(sql`select pg_advisory_xact_lock(192843, 17)`);
      await requireSuperAdmin(tx, actor);
      const command = commandSchema.parse(raw);
      if (command.action === "undo") {
        if (await latestBatch(tx) !== command.batchId) fail("CLEANUP_CHANGED", 409, "The last cleanup has changed. Reload before undoing.");
        const events = await tx.select({ snapshot: adminEvents.snapshot }).from(adminEvents).where(and(
          eq(adminEvents.action, retireAction), sql`${adminEvents.snapshot}->>'batchId' = ${command.batchId}`,
        )).orderBy(sql`${adminEvents.snapshot}->'change'->>'key'`);
        const receipts = events.map(event => event.snapshot as Receipt);
        for (const receipt of receipts) await apply(tx, receipt.change, true, receipt.retiredRevision);
        await tx.insert(adminEvents).values({
          actorUserId: actor, action: undoAction, note: "Restored last launch cleanup", createdAt: sql`clock_timestamp()`,
          snapshot: { batchId: command.batchId, restored: receipts.length },
        });
        return { ...await dashboard(tx), effects: effects(receipts.map(r => r.change)) };
      }

      const { changes, token } = await plan(tx, command.keys);
      if (command.action === "preview") return { token, effects: effects(changes) };
      if (command.token !== token) fail("CLEANUP_CHANGED", 409, "The preview changed. Preview the selection again before removing it.");

      const batchId = randomUUID();
      const audit = [];
      const [timestamp] = await tx.execute<{ created: string }>(sql`SELECT clock_timestamp()::text AS created`);
      const createdAt = sql`${timestamp.created}::timestamptz`;
      for (const change of changes) {
        const retiredRevision = await apply(tx, change, false, change.revision);
        audit.push({ actorUserId: actor, action: retireAction, note: change.effect, createdAt,
          snapshot: { batchId, change, retiredRevision } satisfies Receipt });
      }
      for (let start = 0; start < audit.length; start += 500) {
        await tx.insert(adminEvents).values(audit.slice(start, start + 500));
      }
      return { ...await dashboard(tx), effects: effects(changes) };
    }, { isolationLevel: "serializable" });
  } catch (error) {
    const codes = ["40001", "40P01"];
    if (error instanceof Error && [error, error.cause].some(value =>
      value && typeof value === "object" && "code" in value && codes.includes(String(value.code)))) {
      fail("CLEANUP_CHANGED", 409, "Another write overlapped this cleanup. Reload and try again.");
    }
    throw error;
  }
}
