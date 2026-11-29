import { randomUUID } from "node:crypto";
import { skillIdForName } from "@/fixtures/ids";
import "server-only";
import { asc, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { skills } from "@/db/schema";
import { canonicalSkill, skillKey, validSkillName, STANDARD_SKILLS } from "./vocabulary";
import { StudentProfileError } from "@/profile/service";
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export async function lockSkills(tx: Tx) { await tx.execute(sql`select pg_advisory_xact_lock(842019)`); }
export async function resolveSkillIds(tx: Tx, ids: string[]) {
  if (!ids.some(id => id.startsWith("custom:"))) return ids;
  await lockSkills(tx);
  const rows = await tx.select().from(skills);
  const result: string[] = [];
  let displayOrder = Math.max(999, ...rows.map(s => s.displayOrder)) + 1;
  for (const id of ids) {
    if (!id.startsWith("custom:")) { result.push(id); continue; }
    const name = canonicalSkill(id.slice(7));
    if (!validSkillName(name)) throw new StudentProfileError("INVALID_SKILL", 422, "Invalid custom skill.");
    const key = skillKey(name);
    let match = rows.find(s => skillKey(s.name) === key);
    if (!match) {
      [match] = await tx.insert(skills).values({ id: STANDARD_SKILLS.includes(name) ? skillIdForName(name) : `skill_custom_${randomUUID()}`, name, normalizedName: key, displayOrder: displayOrder++, isStandard: STANDARD_SKILLS.includes(name) }).returning();
      rows.push(match);
    }
    result.push(match.id);
  }
  return [...new Set(result)];
}
export async function validateSkillIds(db: Database, ids: string[]) {
  const existing = ids.filter(id => !id.startsWith("custom:"));
  const valid = existing.length ? await db.select({ id: skills.id }).from(skills).where(inArray(skills.id, existing)) : [];
  if (valid.length !== existing.length) throw new StudentProfileError("INVALID_SKILL", 422, "Choose an existing skill or add a valid custom skill.");
}

export async function registerTechnologies(tx: Tx, names: string[]) {
  const valid = names.filter(validSkillName).map(name => `custom:${name}`);
  const ids = await resolveSkillIds(tx, valid);
  const rows = ids.length ? await tx.select().from(skills).where(inArray(skills.id, ids)) : [];
  return [...new Set(names.map(name => rows.find(row => skillKey(row.name) === skillKey(canonicalSkill(name)))?.name ?? name))];
}

export async function getTechnologyVocabulary(db: Database) {
  return db.select({ id: skills.name, name: skills.name }).from(skills).orderBy(asc(skills.displayOrder), asc(skills.name));
}
