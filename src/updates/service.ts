import { publicPeople, resolveFeaturedPerson, saveArticleStudents, staffTaggedStudents, type PublicPerson } from "./people";
import "server-only";
import { and, desc, eq, getTableColumns, isNotNull, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { articles, articleStudents, adminEvents, studentProfiles, mediaAssets, authUsers } from "@/db/schema";
import { fail, lockStaff } from "@/admin/service";
import { approvedInstitutionalDomains } from "@/verification/config";
import { normalizeInstitutionalEmail } from "@/verification/validation";
import { withoutPublicContacts } from "@/lib/public-contact";
import { hasOfflineConsent, publicArticleVisibility } from "./story-visibility";
import { articleInput, approvalInvalidated, confirmStaffConsent, publishIssues, staffEmailConsentSource } from "./policy";

const { featuredPersonEmail: privateEmailColumn, ...staffArticleFields } = getTableColumns(articles);
const staffProjection = { ...staffArticleFields, hasFeaturedPersonEmail: sql<boolean>`${privateEmailColumn} IS NOT NULL` };

export async function staffArticles(db: Database, actor: string) {
  return db.transaction(async tx => { await lockStaff(tx, actor); const rows = await tx.select(staffProjection).from(articles).orderBy(desc(articles.updatedAt)); return Promise.all(rows.map(async row => withoutPublicContacts({ ...row, taggedStudents: await staffTaggedStudents(tx, row.id) }))); });
}
export async function saveArticle(db: Database, actor: string, raw: unknown) {
  const c = z.object({ id: z.uuid().optional(), version: z.number().int().positive().optional(), action: z.enum(["draft", "in_review", "published", "archived", "request_approval"]), content: articleInput, staffEmailConsent: z.boolean().optional() }).strict().parse(raw);
  return db.transaction(async tx => {
    await lockStaff(tx, actor, true);
    const [before] = c.id ? await tx.select().from(articles).where(eq(articles.id, c.id)).for("update") : [];
    if (c.id && !before) fail("NOT_FOUND", 404);
    if (before && c.version !== before.version) fail("EDIT_CONFLICT", 409, "This post changed. Reload before saving.");
    const content = { ...withoutPublicContacts(c.content), featuredPersonEmail: c.content.featuredPersonEmail };
    const offline = content.category === "student_success" && !content.studentProfileId;
    let featuredPersonEmail = content.featuredPersonEmail === undefined ? before?.featuredPersonEmail ?? null : content.featuredPersonEmail;
    if (featuredPersonEmail) {
      featuredPersonEmail = normalizeInstitutionalEmail(featuredPersonEmail, approvedInstitutionalDomains());
      if (!featuredPersonEmail) fail("INVALID_INSTITUTIONAL_EMAIL", 422, "Use an approved Algoma institutional email.");
    }
    if (!offline) featuredPersonEmail = null;
    const isStory = content.category === "student_success";
    const hasOfflineTags = content.taggedStudents.some(tag => !("profileId" in tag));
    const hasSubjects = isStory || content.taggedStudents.length > 0;
    const recordingConsent = c.staffEmailConsent === true && hasSubjects;
    // Older approval requests can still finish through the existing approval flow.
    if (hasSubjects && c.action === "published" && !recordingConsent &&
        (c.staffEmailConsent === false || offline || hasOfflineTags)) {
      fail("STAFF_CONSENT_REQUIRED", 422, confirmStaffConsent);
    }
    if (!recordingConsent && (offline || hasOfflineTags)) {
      fail("STAFF_CONSENT_REQUIRED", 422, "Confirm email consent before saving an off-platform student. You can save the draft without that student.");
    }
    const [profile] = isStory && c.content.studentProfileId ? await tx.select({
      publicationStatus: studentProfiles.publicationStatus, name: authUsers.name,
    }).from(studentProfiles).innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
      .where(eq(studentProfiles.id, c.content.studentProfileId)).for("share") : [];
    if (isStory && c.content.studentProfileId && !profile) fail("PROFILE_NOT_FOUND", 422, "Choose an existing student profile.");
    content.consentSource = recordingConsent && isStory ? staffEmailConsentSource : "";
    if (recordingConsent && profile) {
      // The existing consent constraint requires a subject name even for linked profiles.
      content.featuredPersonName = withoutPublicContacts(profile.name).trim().slice(0, 120);
      if (before?.studentProfileId !== content.studentProfileId) {
        content.featuredPersonRole = "";
        content.featuredPersonMediaId = null;
      }
      if (!content.featuredPersonName) fail("INVALID_STUDENT_NAME", 422, "The linked profile needs a display name before consent can be recorded.");
    }
    const approved = before && !approvalInvalidated(withoutPublicContacts(before), content) ? before.studentApprovedAt : null;
    if (c.content.coverMediaId) {
      const [media] = await tx.select({ kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, c.content.coverMediaId));
      if (media?.kind !== "article_cover") fail("INVALID_COVER", 422, "Upload an image using the Cover image control.");
    }
    if (content.featuredPersonMediaId) {
      const [media] = await tx.select({ kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, content.featuredPersonMediaId));
      if (media?.kind !== "featured_person") fail("INVALID_STORY_PHOTO", 422, "Upload the photo using the Student story photo control.");
    }
    const status = c.action === "request_approval" ? "in_review" : c.action;
    if (c.action === "request_approval" && (content.category !== "student_success" || !content.studentProfileId)) fail("INVALID_APPROVAL_REQUEST", 422);
    if (status === "published") {
      const issues = publishIssues(content, Boolean(approved), profile?.publicationStatus === "published", recordingConsent);
      if (issues.length) fail("PUBLICATION_VALIDATION", 422, issues.join(" "));
    }
    const now = new Date();
    const person = offline ? await resolveFeaturedPerson(tx, { featuredPersonId: content.featuredPersonId, name: content.featuredPersonName, role: content.featuredPersonRole, mediaId: content.featuredPersonMediaId, email: content.featuredPersonEmail === undefined && !before?.featuredPersonEmail ? undefined : featuredPersonEmail }) : null;
    const { taggedStudents, ...articleContent } = content;
    const values = {
      ...articleContent,
      featuredPersonId: person?.id ?? (content.studentProfileId && before?.studentProfileId === content.studentProfileId ? before.featuredPersonId : null),
      featuredPersonEmail,
      consentRecordedBy: recordingConsent && isStory ? actor : null,
      consentRecordedAt: recordingConsent && isStory ? now : null,
      status,
      studentApprovedAt: approved,
      approvalRequestedAt: c.action === "request_approval" ? now : approved ? before?.approvalRequestedAt : null,
      updatedBy: actor, updatedAt: now, version: (before?.version ?? 0) + 1,
      publishedAt: status === "published" ? before?.publishedAt ?? now : before?.publishedAt ?? null,
    };
    const [saved] = before
      ? await tx.update(articles).set(values).where(eq(articles.id, before.id)).returning(staffProjection)
      : await tx.insert(articles).values({ ...values, createdBy: actor }).returning(staffProjection);
    await saveArticleStudents(tx, actor, saved.id, taggedStudents, recordingConsent ? staffEmailConsentSource : "");
    const snapshot = { taggedStudents: taggedStudents.length, articleId: saved.id, previousStatus: before?.status ?? null, status: saved.status, version: saved.version };
    await tx.insert(adminEvents).values({ actorUserId: actor, action: `article_${c.action}`, note: "", snapshot });
    if (recordingConsent) await tx.insert(adminEvents).values({
      actorUserId: actor, action: "consent_recorded_offline", note: "",
      snapshot: { articleId: saved.id, recordedAt: now.toISOString(), version: saved.version, taggedStudents: taggedStudents.length },
    });
    return withoutPublicContacts({ ...saved, taggedStudents: await staffTaggedStudents(tx, saved.id) });
  });
}
export async function studentStoriesForApproval(db: Database, actor: string) {
  return db.select({ article: {
    id: articles.id, slug: articles.slug, title: articles.title, excerpt: articles.excerpt, bodyMarkdown: articles.bodyMarkdown,
    coverMediaId: articles.coverMediaId, coverAlt: articles.coverAlt, version: articles.version,
    status: articles.status, studentNote: articles.studentNote,
  } }).from(articles).innerJoin(studentProfiles, eq(studentProfiles.id, articles.studentProfileId))
    .where(and(eq(studentProfiles.ownerUserId, actor), eq(articles.category, "student_success"),
      or(and(eq(articles.status, "in_review"), isNotNull(articles.approvalRequestedAt)), eq(articles.status, "published"))));
}
export async function respondToStory(db: Database, actor: string, raw: unknown) {
  const c = z.object({ id: z.uuid(), version: z.number().int().positive(), approve: z.boolean().optional(), takedown: z.literal(true).optional(), note: z.string().trim().max(2000) }).strict().refine(v => v.takedown ? v.approve === undefined : v.approve !== undefined).parse(raw);
  if (!c.approve && !c.note) fail("NOTE_REQUIRED", 422, "Tell staff what to change.");
  return db.transaction(async tx => {
    const [a] = await tx.select().from(articles).where(eq(articles.id, c.id)).for("update");
    if (!a || a.category !== "student_success" || !a.studentProfileId || (c.takedown ? a.status !== "published" : a.status !== "in_review" || !a.approvalRequestedAt)) fail("NOT_FOUND", 404);
    const [profile] = await tx.select().from(studentProfiles).where(and(eq(studentProfiles.id, a.studentProfileId), eq(studentProfiles.ownerUserId, actor))).for("share");
    if (!profile) fail("FORBIDDEN", 403);
    if (a.version !== c.version) fail("EDIT_CONFLICT", 409, "The story changed. Reload and read the latest version.");
    if (c.takedown) {
      await tx.update(articles).set({ studentNote: c.note, version: a.version + 1, updatedBy: actor, updatedAt: new Date() }).where(eq(articles.id, a.id));
      await tx.insert(adminEvents).values({ actorUserId: actor, action: "article_takedown_requested", note: "",
        snapshot: { articleId: a.id, version: a.version + 1 } });
      return { saved: true };
    }
    const [saved] = await tx.update(articles).set({ studentApprovedAt: c.approve ? new Date() : null, studentNote: c.note, approvalRequestedAt: null, updatedBy: actor, updatedAt: new Date(), version: a.version + 1 }).where(eq(articles.id, a.id)).returning();
    await tx.insert(adminEvents).values({ actorUserId: actor, action: c.approve ? "article_student_approved" : "article_changes_requested", note: "", snapshot: { articleId: a.id, version: saved.version } });
    return { saved: true };
  });
}
const publicFields = {
  id: articles.id, slug: articles.slug, category: articles.category, title: articles.title, excerpt: articles.excerpt,
  bodyMarkdown: articles.bodyMarkdown, coverMediaId: articles.coverMediaId, coverAlt: articles.coverAlt,
  eventName: articles.eventName, eventDate: articles.eventDate, eventLocation: articles.eventLocation,
  tags: articles.tags, authorDisplayName: articles.authorDisplayName, publishedAt: articles.publishedAt, updatedAt: articles.updatedAt,
};

export async function publicArticles(db: Pick<Database, "select">, category?: string, limit?: number, slug?: string) {
  const query = db.select({
    ...publicFields,
    profile: { id: studentProfiles.id, name: authUsers.name, headline: studentProfiles.headline, avatarMediaId: studentProfiles.avatarMediaId },
    offline: and(hasOfflineConsent, sql`NOT EXISTS (
      SELECT 1 FROM ${studentProfiles} AS subject WHERE subject.id = ${articles.studentProfileId}
        AND subject.retired_at IS NOT NULL AND NOT subject.retired_with_public_credit
    )`)!,
    offlineName: articles.featuredPersonName,
    offlineRole: articles.featuredPersonRole,
    offlinePhoto: articles.featuredPersonMediaId,
    personId: articles.featuredPersonId,
  }).from(articles)
    .leftJoin(studentProfiles, and(eq(studentProfiles.id, articles.studentProfileId), eq(studentProfiles.publicationStatus, "published")))
    .leftJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
    .where(and(publicArticleVisibility, slug ? eq(articles.slug, slug) : undefined,
      category === "updates" ? or(eq(articles.category, "event"), eq(articles.category, "news"))
        : category === "student_success" || category === "event" || category === "news" ? eq(articles.category, category) : undefined))
    .orderBy(desc(articles.publishedAt), desc(articles.id));
  const rows = await (limit ? query.limit(limit) : query);
  const tags = rows.length ? await db.select({ articleId: articleStudents.articleId, linkedProfileId: articleStudents.profileId, profileId: studentProfiles.id, name: authUsers.name, headline: studentProfiles.headline, avatar: studentProfiles.avatarMediaId, personId: articleStudents.featuredPersonId, offlineName: articleStudents.name, offlineRole: articleStudents.role, offlinePhoto: articleStudents.mediaId }).from(articleStudents)
    .leftJoin(studentProfiles, and(eq(studentProfiles.id, articleStudents.profileId), eq(studentProfiles.publicationStatus, "published")))
    .leftJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId)).where(inArray(articleStudents.articleId, rows.map(r => r.id))).orderBy(articleStudents.displayOrder) : [];
  const people = await publicPeople(db, [...new Set([...rows.map(r => r.personId), ...tags.map(t => t.personId)].filter((id): id is string => Boolean(id)))]);
  return rows.map(({ profile, offline, offlineName, offlineRole, offlinePhoto, personId, ...post }) => {
    const person = personId ? people.get(personId) : undefined;
    const student: PublicPerson | null = post.category !== "student_success" ? null
      : profile?.id && profile.name ? { ...profile, id: profile.id, name: profile.name, headline: profile.headline ?? "" }
      : offline && person !== null ? person?.id ? person : { id: null, name: offlineName, headline: offlineRole, avatarMediaId: offlinePhoto, featuredPersonId: personId ?? post.id }
      : null;
    const taggedStudents = tags.filter(t => t.articleId === post.id).flatMap(t => {
      if (t.profileId && t.name) return [{ id: t.profileId, name: t.name, headline: t.headline!, avatarMediaId: t.avatar } as PublicPerson];
      const person = t.personId ? people.get(t.personId) : undefined;
      if (person === null) return [];
      if (person) return [person.id ? person : { id: null, name: t.offlineName, headline: t.offlineRole, avatarMediaId: t.offlinePhoto, featuredPersonId: person.featuredPersonId }];
      return t.offlineName && t.linkedProfileId ? [{ id: null, name: t.offlineName, headline: "", avatarMediaId: null, featuredPersonId: t.linkedProfileId }] : [];
    });
    return withoutPublicContacts({ ...post, student, studentProfileId: student?.id ?? null, taggedStudents });
  });
}
export type PublicArticle = Omit<Awaited<ReturnType<typeof publicArticles>>[number], "taggedStudents"> & { taggedStudents?: PublicPerson[] };

export async function publicArticle(db: Database, slug: string) {
  const rows = await publicArticles(db, undefined, 1, slug);
  return rows[0] ?? null;
}
