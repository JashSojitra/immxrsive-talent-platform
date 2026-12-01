import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { legacyIdentityMap, partnerCompanies, studentProfiles, students } from "@/db/schema";

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export type MergeKind = "students" | "companies";

export async function publicRecordRedirect(db: Database, kind: MergeKind, id: string) {
  const table = kind === "students" ? students : partnerCompanies;
  // The original map is provenance. The tombstone supplies the canonical target.
  const mappedId = db.select({ id: legacyIdentityMap.internalId }).from(legacyIdentityMap)
    .where(and(eq(legacyIdentityMap.entityType, kind), eq(legacyIdentityMap.legacyId, id)));
  const normalizedId = kind === "companies" && uuidPattern.test(id) ? id.toLowerCase() : id;
  const [direct] = kind === "students" || uuidPattern.test(id)
    ? await db.select({ id: table.id, mergedIntoId: table.mergedIntoId }).from(table).where(eq(table.id, normalizedId))
    : [];
  if (direct) return direct.mergedIntoId;

  const [mapped] = await db.select({ id: table.id, mergedIntoId: table.mergedIntoId })
    .from(table).where(eq(table.id, kind === "students" ? sql`(${mappedId})` : sql`(${mappedId})::uuid`));
  if (!mapped) return null;
  if (kind === "students" && uuidPattern.test(id)) {
    const [profile] = await db.select({ id: studentProfiles.id }).from(studentProfiles).where(eq(studentProfiles.id, id));
    if (profile) return null;
  }
  return mapped.mergedIntoId ?? mapped.id;
}
