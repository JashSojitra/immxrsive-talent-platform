import { and, eq, isNotNull, isNull, inArray, ne, or } from "drizzle-orm";
import type { Database } from "@/db/client";
import { adminEvents, articles, featuredPeople, studentAffiliations, studentProfiles } from "@/db/schema";

import { getOwnedLegacyProfile, lockProfileAccount } from "@/profile/legacy-ownership";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Offline consent is already on record. Linking changes attribution, not consent. */
export async function linkVerifiedStories(tx: Tx, userId: string) {
  const verifiedEmail = tx.select({ email: studentAffiliations.institutionalEmail }).from(studentAffiliations)
    .where(and(eq(studentAffiliations.userId, userId), eq(studentAffiliations.status, "verified")));
  const eligible = and(or(inArray(articles.featuredPersonEmail, verifiedEmail), inArray(articles.featuredPersonId, tx.select({ id: featuredPeople.id }).from(featuredPeople).where(inArray(featuredPeople.email, verifiedEmail)))), eq(articles.category, "student_success"),
    ne(articles.status, "archived"), isNull(articles.studentProfileId), isNotNull(articles.consentRecordedAt));
  await lockProfileAccount(tx, userId);
  if (await getOwnedLegacyProfile(tx, userId)) return;
  const candidates = await tx.select({ id: articles.id, version: articles.version, status: articles.status }).from(articles)
    .where(eligible).orderBy(articles.id).for("update");
  const people = await tx.select({ id: featuredPeople.id }).from(featuredPeople).where(and(inArray(featuredPeople.email, verifiedEmail), isNull(featuredPeople.profileId)));
  if (!candidates.length && !people.length) return;

  await tx.insert(studentProfiles).values({ ownerUserId: userId }).onConflictDoNothing();
  const [profile] = await tx.select({ id: studentProfiles.id }).from(studentProfiles)
    .where(eq(studentProfiles.ownerUserId, userId));
  for (const person of people) {
    await tx.update(featuredPeople).set({ profileId: profile.id }).where(eq(featuredPeople.id, person.id));
    await tx.insert(adminEvents).values({ actorUserId: userId, action: "featured_person_profile_linked", note: "", snapshot: { featuredPersonId: person.id, profileId: profile.id } });
  }
  for (const candidate of candidates) {
    await tx.update(articles).set({
      studentProfileId: profile.id, featuredPersonEmail: null, version: candidate.version + 1, updatedAt: new Date(),
      // A story that was never published must go through the usual linked approval.
      ...(candidate.status === "published" ? {} : { consentRecordedAt: null, consentRecordedBy: null }),
    }).where(eq(articles.id, candidate.id));
    await tx.insert(adminEvents).values({
      actorUserId: userId, action: "article_profile_linked", note: "",
      snapshot: { articleId: candidate.id, profileId: profile.id },
    });
  }
}
