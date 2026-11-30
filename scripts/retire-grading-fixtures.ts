import "dotenv/config";

import { readFile } from "node:fs/promises";
import { and, eq, inArray, sql } from "drizzle-orm";
import { canManage } from "../src/admin/policy";
import { createDatabase } from "../src/db/client";
import { logicalDatabaseIdentity } from "../src/db/safety";
import { adminEvents, legacyIdentityMap, partnerCompanies, projects, students, studioRoles } from "../src/db/schema";
import type { Role } from "../src/studio/policy";

const entities = ["students", "projects", "companies"] as const;
type Entity = typeof entities[number];
type Target = { entity: Entity; id: string; legacyId: string; from: string; to: string };
const auditAction = "retire_grading_fixture";

class UsageError extends Error {}

async function fixtureIds(file: string) {
  const source = JSON.parse(await readFile(new URL(`../data/fixtures/final/${file}`, import.meta.url), "utf8")) as
    Record<Entity, { id?: string; legacy_id?: string }[]>;
  return Object.fromEntries(entities.map(entity => [
    entity, source[entity].map(row => row.legacy_id ?? row.id!),
  ])) as Record<Entity, string[]>;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.length === 1 && args[0] === "--dry-run";
  const actor = args[0] === "--actor" && args.length === 2 ? args[1]?.trim() : undefined;
  if (!dryRun && (!actor || actor.startsWith("--"))) {
    throw new UsageError("Usage: npm run fixtures:retire-grading -- --dry-run | --actor <staff-account-id>");
  }

  const url = process.env.DATABASE_URL;
  if (!url) throw new UsageError("DATABASE_URL is required.");
  const database = logicalDatabaseIdentity(url).key;
  const legacy = await fixtureIds("legacy_export.json");
  const scale = await fixtureIds("scale_fixture.json");
  const { db, client } = createDatabase(url);
  try {
    const changes = await db.transaction(async tx => {
      if (actor) {
        const [grant] = await tx.select({ role: studioRoles.role }).from(studioRoles)
          .where(eq(studioRoles.userId, actor)).for("share");
        if (!grant || !canManage(grant.role as Role)) {
          throw new UsageError("The audit actor must be an XR administrator or platform super administrator.");
        }
      }

      // Use the same lock as the legacy importer so its writes and retirement cannot overlap.
      await tx.execute(sql`select pg_advisory_xact_lock(192843, 17)`);
      const scope = (entity: Entity) => and(
        eq(legacyIdentityMap.entityType, entity),
        inArray(legacyIdentityMap.legacyId, [...legacy[entity], ...scale[entity]]),
      );
      const priorEvents = await tx.select({
        entity: sql<string>`${adminEvents.snapshot}->>'entity'`,
        id: sql<string>`${adminEvents.snapshot}->>'id'`,
      }).from(adminEvents).where(eq(adminEvents.action, auditAction));
      const retired = new Set(priorEvents.map(row => `${row.entity}:${row.id}`));

      const studentQuery = tx.select({
        id: students.id, legacyId: legacyIdentityMap.legacyId, from: students.profileStatus,
      }).from(students).innerJoin(legacyIdentityMap, eq(legacyIdentityMap.internalId, students.id))
        .where(and(scope("students"), sql`${students.retiredAt} IS NULL`)).orderBy(legacyIdentityMap.legacyId);
      const mappedStudents = await (dryRun ? studentQuery : studentQuery.for("update", { of: students }));

      const projectQuery = tx.select({
        id: projects.id, legacyId: legacyIdentityMap.legacyId, from: projects.publicationStatus,
      }).from(projects).innerJoin(legacyIdentityMap, eq(legacyIdentityMap.internalId, projects.id))
        .where(scope("projects")).orderBy(legacyIdentityMap.legacyId);
      const mappedProjects = await (dryRun ? projectQuery : projectQuery.for("update", { of: projects }));

      const companyQuery = tx.select({
        id: partnerCompanies.id, legacyId: legacyIdentityMap.legacyId, from: partnerCompanies.status,
      }).from(partnerCompanies).innerJoin(legacyIdentityMap, eq(legacyIdentityMap.internalId, sql`${partnerCompanies.id}::text`))
        .where(scope("companies")).orderBy(legacyIdentityMap.legacyId);
      const mappedCompanies = await (dryRun ? companyQuery : companyQuery.for("update", { of: partnerCompanies }));

      const targets: Target[] = [
        ...mappedStudents.map(row => ({ ...row, entity: "students" as const, to: "retired" })),
        ...mappedProjects.filter(row => row.from !== "unpublished" || !retired.has(`projects:${row.id}`))
          .map(row => ({ ...row, entity: "projects" as const, to: "unpublished" })),
        ...mappedCompanies.filter(row => row.from !== "draft" || !retired.has(`companies:${row.id}`))
          .map(row => ({ ...row, entity: "companies" as const, to: "draft" })),
      ];
      if (dryRun || !actor || targets.length === 0) return targets;

      const now = new Date();
      const ids = (entity: Entity) => targets.filter(target => target.entity === entity).map(target => target.id);
      const studentIds = ids("students");
      if (studentIds.length) await tx.update(students).set({
        profileStatus: "unpublished",
        publicationManagedLocally: true,
        retiredAt: now,
        retiredWithPublicCredit: sql`${students.retiredWithPublicCredit} OR ${students.profileStatus} = 'published'`,
      }).where(inArray(students.id, studentIds));
      const projectIds = ids("projects");
      if (projectIds.length) await tx.update(projects).set({
        publicationStatus: "unpublished", updatedAt: now, version: sql`${projects.version} + 1`,
      }).where(inArray(projects.id, projectIds));
      const companyIds = ids("companies");
      if (companyIds.length) await tx.update(partnerCompanies).set({
        status: "draft", updatedAt: now, version: sql`${partnerCompanies.version} + 1`,
      }).where(inArray(partnerCompanies.id, companyIds));

      await tx.insert(adminEvents).values(targets.map(target => ({
        actorUserId: actor, action: auditAction, note: "Post-grading fixture retirement", snapshot: target,
      })));
      return targets;
    });
    console.log(JSON.stringify({ database, dryRun, changes }, null, 2));
  } finally {
    await client.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof UsageError ? error.message : "Fixture retirement failed. Check the database target, connection and migrations.");
  process.exitCode = 1;
}
