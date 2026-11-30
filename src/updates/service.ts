import "server-only";
import { and, desc, eq, getTableColumns, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { articles, adminEvents, studentProfiles, mediaAssets, authUsers } from "@/db/schema";
import { fail, lockStaff } from "@/admin/service";
import { approvedInstitutionalDomains } from "@/verification/config";
import { normalizeInstitutionalEmail } from "@/verification/validation";
import { withoutPublicContacts } from "@/lib/public-contact";
import { hasOfflineConsent, publicArticleVisibility } from "./story-visibility";
import { articleInput, approvalInvalidated, publishIssues } from "./policy";
import type { StoryProfile } from "./policy";

export async function staffStoryProfiles(db: Database, actor: string, query: { id: string } | { name: string }): Promise<StoryProfile[]> {
  return db.transaction(async tx => {
    await lockStaff(tx, actor);
    const rows = await tx.select({ id: studentProfiles.id, name: authUsers.name, status: studentProfiles.publicationStatus })
      .from(studentProfiles).innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
      .where("id" in query ? eq(studentProfiles.id, query.id) : sql`strpos(lower(${authUsers.name}), lower(${query.name})) > 0`)
      .orderBy(authUsers.name, studentProfiles.id).limit(20);
    return withoutPublicContacts(rows).map(profile => ({ ...profile, name: profile.name.trim() || "Unnamed student" }));
  });
}

const { featuredPersonEmail: privateEmailColumn, ...staffArticleFields } = getTableColumns(articles);
const staffProjection = { ...staffArticleFields, hasFeaturedPersonEmail: sql<boolean>`${privateEmailColumn} IS NOT NULL` };

export async function staffArticles(db: Database, actor: string) {
  return db.transaction(async tx => { await lockStaff(tx, actor); return withoutPublicContacts(await tx.select(staffProjection).from(articles).orderBy(desc(articles.updatedAt))); });
}
export async function saveArticle(db: Database, actor: string, raw: unknown) {
  const c = z.object({ id: z.uuid().optional(), version: z.number().int().positive().optional(), action: z.enum(["draft", "in_review", "published", "archived", "request_approval"]), content: articleInput }).strict().parse(raw);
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
    // A direct profile assignment cannot inherit consent from a different student.
    const sameRevision = before && !approvalInvalidated(withoutPublicContacts(before), content);
    const approved = sameRevision ? before.studentApprovedAt : null;
    const preservedConsent = Boolean(sameRevision && before?.consentRecordedAt && before.consentRecordedBy
      && (before.studentProfileId || before.featuredPersonEmail === featuredPersonEmail));
    const recordingConsent = offline && !preservedConsent;
    const [profile] = c.content.studentProfileId ? await tx.select().from(studentProfiles).where(eq(studentProfiles.id, c.content.studentProfileId)).for("share") : [];
    if (c.content.studentProfileId && !profile) fail("PROFILE_NOT_FOUND", 422);
    if (c.content.coverMediaId) {
      const [media] = await tx.select({ kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, c.content.coverMediaId));
      if (media?.kind !== "article_cover") fail("INVALID_COVER", 422);
    }
    if (content.featuredPersonMediaId) {
      const [media] = await tx.select({ kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, content.featuredPersonMediaId));
      if (media?.kind !== "featured_person") fail("INVALID_STORY_PHOTO", 422);
    }
    const status = c.action === "request_approval" ? "in_review" : c.action;
    if (c.action === "request_approval" && (content.category !== "student_success" || !content.studentProfileId)) fail("INVALID_APPROVAL_REQUEST", 422);
    if (status === "published") {
      const issues = publishIssues(content, profile?.publicationStatus === "published", offline || preservedConsent);
      if (issues.length) fail("PUBLICATION_VALIDATION", 422, issues.join(" "));
    }
    const now = new Date();
    const values = {
      ...content,
      featuredPersonEmail,
      consentRecordedBy: recordingConsent ? actor : preservedConsent ? before?.consentRecordedBy ?? null : null,
      consentRecordedAt: recordingConsent ? now : preservedConsent ? before?.consentRecordedAt ?? null : null,
      status,
      studentApprovedAt: approved,
      approvalRequestedAt: c.action === "request_approval" ? now : approved ? before?.approvalRequestedAt : null,
      updatedBy: actor, updatedAt: now, version: (before?.version ?? 0) + 1,
      publishedAt: status === "published" ? before?.publishedAt ?? now : before?.publishedAt ?? null,
    };
    const [saved] = before
      ? await tx.update(articles).set(values).where(eq(articles.id, before.id)).returning(staffProjection)
      : await tx.insert(articles).values({ ...values, createdBy: actor }).returning(staffProjection);
    const snapshot = { articleId: saved.id, previousStatus: before?.status ?? null, status: saved.status, version: saved.version };
    await tx.insert(adminEvents).values({ actorUserId: actor, action: `article_${c.action}`, note: "", snapshot });
    if (status === "published" && content.category === "student_success" && content.studentProfileId && !approved && !preservedConsent) {
      await tx.insert(adminEvents).values({ actorUserId: actor, action: "published_without_student_approval", note: "", snapshot });
    }
    if (recordingConsent) await tx.insert(adminEvents).values({
      actorUserId: actor, action: "consent_recorded_offline", note: "",
      snapshot: { articleId: saved.id, recordedAt: now.toISOString(), version: saved.version },
    });
    return withoutPublicContacts(saved);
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
    offline: hasOfflineConsent,
    offlineName: articles.featuredPersonName,
    offlineRole: articles.featuredPersonRole,
    offlinePhoto: articles.featuredPersonMediaId,
  }).from(articles)
    .leftJoin(studentProfiles, and(eq(studentProfiles.id, articles.studentProfileId), eq(studentProfiles.publicationStatus, "published")))
    .leftJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
    .where(and(publicArticleVisibility, slug ? eq(articles.slug, slug) : undefined,
      category === "updates" ? or(eq(articles.category, "event"), eq(articles.category, "news"))
        : category === "student_success" || category === "event" || category === "news" ? eq(articles.category, category) : undefined))
    .orderBy(desc(articles.publishedAt), desc(articles.id));
  const rows = await (limit ? query.limit(limit) : query);
  return rows.map(({ profile, offline, offlineName, offlineRole, offlinePhoto, ...post }) => {
    const student = post.category !== "student_success" ? null
      : profile?.id && profile.name ? { ...profile, name: profile.name }
      : offline ? { id: null, name: offlineName, headline: offlineRole, avatarMediaId: offlinePhoto }
      : null;
    return withoutPublicContacts({ ...post, student, studentProfileId: student?.id ?? null });
  });
}
export type PublicArticle = Awaited<ReturnType<typeof publicArticles>>[number];
export async function publicArticle(db: Database, slug: string) {
  const rows = await publicArticles(db, undefined, 1, slug);
  return rows[0] ?? null;
}
