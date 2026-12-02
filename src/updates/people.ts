import { randomUUID } from "node:crypto";
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { articleStudents, authUsers, featuredPeople, mediaAssets, studentAffiliations, studentProfiles } from "@/db/schema";
import { fail, lockStaff } from "@/admin/service";
import { approvedInstitutionalDomains } from "@/verification/config";
import { normalizeInstitutionalEmail } from "@/verification/validation";
import { withoutPublicContacts } from "@/lib/public-contact";
import type { TaggedStudentInput } from "./policy";
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type PublicPerson = { id: string | null; name: string; headline: string; avatarMediaId: string | null; featuredPersonId?: string };
export async function resolveFeaturedPerson(tx: Tx, input: { featuredPersonId?: string | null; name: string; role: string; mediaId: string | null; email?: string | null }) {
  await tx.execute(sql`select pg_advisory_xact_lock(842020)`);
  const email = input.email ? normalizeInstitutionalEmail(input.email, approvedInstitutionalDomains()) : null;
  if (input.email && !email) fail("INVALID_INSTITUTIONAL_EMAIL", 422, "Use an approved Algoma institutional email.");
  if (input.mediaId) {
    const [media] = await tx.select({ kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, input.mediaId));
    if (media?.kind !== "featured_person") fail("INVALID_STORY_PHOTO", 422);
  }
  const name = withoutPublicContacts(input.name).trim();
  if (!name) fail("INVALID_STUDENT_NAME", 422);
  // Names are not identities: reuse the selected person or match a private verified address.
  const key = email ? `email:${email}` : `person:${randomUUID()}`;
  const [existing] = await tx.select().from(featuredPeople).where(input.featuredPersonId ? eq(featuredPeople.id, input.featuredPersonId) : eq(featuredPeople.identityKey, key)).for("update");
  if (input.featuredPersonId && !existing) fail("PERSON_NOT_FOUND", 422);
  const [linked] = email ? await tx.select({ id: studentProfiles.id }).from(studentAffiliations).innerJoin(studentProfiles, eq(studentProfiles.ownerUserId, studentAffiliations.userId)).where(and(eq(studentAffiliations.institutionalEmail, email), eq(studentAffiliations.status, "verified"))).limit(1) : [];
  const values = { name, role: withoutPublicContacts(input.role), mediaId: input.mediaId, ...(input.email !== undefined ? { email } : {}), ...(linked ? { profileId: linked.id } : {}) };
  if (existing) {
    const [saved] = await tx.update(featuredPeople).set(values).where(eq(featuredPeople.id, existing.id)).returning(); return saved;
  }
  const [saved] = await tx.insert(featuredPeople).values({ ...values, identityKey: key }).returning(); return saved;
}
export async function saveArticleStudents(tx: Tx, actor: string, articleId: string, tags: TaggedStudentInput[], consentSource: string) {
  await tx.delete(articleStudents).where(eq(articleStudents.articleId, articleId));
  const seen = new Set<string>();
  for (const [displayOrder, tag] of tags.entries()) {
    let profileId: string | null = null; let featuredPersonId: string | null = null;
    let name = "";
    if ("profileId" in tag) {
      const [profile] = await tx.select({ id: studentProfiles.id, name: authUsers.name }).from(studentProfiles)
        .innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId)).where(eq(studentProfiles.id, tag.profileId));
      if (!profile) fail("PROFILE_NOT_FOUND", 422, "Choose an existing student profile.");
      profileId = profile.id;
      if (consentSource) name = withoutPublicContacts(profile.name).trim();
    } else featuredPersonId = (await resolveFeaturedPerson(tx, { ...tag, email: tag.email })).id;
    const key = profileId ?? featuredPersonId!;
    if (seen.has(key)) continue; seen.add(key);
    await tx.insert(articleStudents).values({ articleId, profileId, featuredPersonId, displayOrder, recordedBy: actor, name, ...("profileId" in tag ? {} : { name: withoutPublicContacts(tag.name), role: withoutPublicContacts(tag.role), mediaId: tag.mediaId }), consentSource });
  }
}
export async function staffTaggedStudents(db: Pick<Database, "select">, articleId: string): Promise<TaggedStudentInput[]> {
  const rows = await db.select({ profileId: articleStudents.profileId, personId: articleStudents.featuredPersonId, name: articleStudents.name, role: articleStudents.role, mediaId: articleStudents.mediaId, profileName: authUsers.name, consentSource: articleStudents.consentSource }).from(articleStudents).leftJoin(featuredPeople, eq(featuredPeople.id, articleStudents.featuredPersonId)).leftJoin(studentProfiles, eq(studentProfiles.id, articleStudents.profileId)).leftJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId)).where(eq(articleStudents.articleId, articleId)).orderBy(asc(articleStudents.displayOrder));
  return withoutPublicContacts(rows.map(r => r.profileId ? { profileId: r.profileId, name: r.profileName ?? undefined } : { featuredPersonId: r.personId, name: r.name!, role: r.role!, mediaId: r.mediaId, consentSource: r.consentSource }));
}
export async function publicPeople(db: Pick<Database, "select">, ids: string[]): Promise<Map<string, PublicPerson | null>> {
  if (!ids.length) return new Map();
  const rows = await db.select({
    personId: featuredPeople.id, name: featuredPeople.name, role: featuredPeople.role, mediaId: featuredPeople.mediaId,
    profileId: studentProfiles.id, profileName: authUsers.name, headline: studentProfiles.headline,
    avatar: studentProfiles.avatarMediaId, status: studentProfiles.publicationStatus,
    retiredAt: studentProfiles.retiredAt, publicCredit: studentProfiles.retiredWithPublicCredit,
  }).from(featuredPeople).leftJoin(studentProfiles, eq(studentProfiles.id, featuredPeople.profileId))
    .leftJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId)).where(inArray(featuredPeople.id, ids));
  return new Map(rows.map(r => {
    if (r.retiredAt && !r.publicCredit) return [r.personId, null];
    const visible = r.status === "published";
    return [r.personId, withoutPublicContacts({
      id: visible ? r.profileId : null, name: visible ? r.profileName! : r.name,
      headline: visible ? r.headline! : r.role, avatarMediaId: visible ? r.avatar : r.mediaId,
      featuredPersonId: r.personId,
    })];
  }));
}
export async function staffPeople(db: Database, actor: string) {
  return db.transaction(async tx => { await lockStaff(tx, actor); return withoutPublicContacts(await tx.select({ id: featuredPeople.id, name: featuredPeople.name, role: featuredPeople.role, mediaId: featuredPeople.mediaId }).from(featuredPeople).orderBy(featuredPeople.name)); });
}
