import "./setup";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createDatabase } from "@/db/client";
import { adminEvents, articles, authUsers, studentProfiles, studioRoles, affiliationVerificationChallenges, studentAffiliations, inquiries } from "@/db/schema";
import { emptyArticle } from "@/updates/policy";
vi.mock("server-only",()=>({}));
import { worldUpdates } from "@/updates/world";
import { syncSignedInCredits } from "@/admin/credit-links";
import { confirmAffiliationVerification } from "@/verification/service";
import { createVerificationToken, hashVerificationToken } from "@/verification/security";
import { createContextualInquiry } from "@/db/queries/inquiry";
import { publicArticle, publicArticles, respondToStory, saveArticle, staffArticles, staffStoryProfiles, studentStoriesForApproval } from "@/updates/service";
const c=createDatabase(process.env.TEST_DATABASE_URL!);const actor=randomUUID(),owner=randomUUID(),outsider=randomUUID();let profileId:string;
beforeAll(async()=>{
  await migrate(c.db,{migrationsFolder:"drizzle"});
  await c.db.insert(authUsers).values([actor,owner,outsider].map((id,index)=>({id,name:`Synthetic updates user ${index}`,email:`${id}@example.test`})));await c.db.insert(studioRoles).values({userId:actor,role:"platform_super_admin"});
  const [profile]=await c.db.insert(studentProfiles).values({ownerUserId:owner,publicationStatus:"published"}).returning();profileId=profile.id;
});
afterAll(async()=>{await c.client.end();});
test("approval is owned, revision-bound, audited, and reset by edits",async()=>{
  const content={...emptyArticle,title:"Synthetic consent story",slug:"synthetic-consent-story",excerpt:"Test excerpt",bodyMarkdown:"Test content",authorDisplayName:"Test staff",category:"student_success" as const,studentProfileId:profileId};
  const draft=await saveArticle(c.db,actor,{action:"request_approval",content});
  expect(await publicArticles(c.db)).toHaveLength(0);expect(await studentStoriesForApproval(c.db,owner)).toHaveLength(1);expect(await studentStoriesForApproval(c.db,outsider)).toHaveLength(0);
  await expect(respondToStory(c.db,outsider,{id:draft.id,version:draft.version,approve:true,note:""})).rejects.toMatchObject({status:403});
  await respondToStory(c.db,owner,{id:draft.id,version:draft.version,approve:false,note:"Please correct the introduction"});
  const [feedback]=await c.db.select().from(articles).where(eq(articles.id,draft.id));expect(feedback.studentNote).toContain("introduction");
  const review=await saveArticle(c.db,actor,{id:draft.id,version:feedback.version,action:"request_approval",content});
  await expect(respondToStory(c.db,owner,{id:draft.id,version:feedback.version,approve:true,note:""})).rejects.toMatchObject({status:409});
  await respondToStory(c.db,owner,{id:draft.id,version:review.version,approve:true,note:""});
  const [approved]=await c.db.select().from(articles).where(eq(articles.id,draft.id));
  const published=await saveArticle(c.db,actor,{id:draft.id,version:approved.version,action:"published",content});
  const world = await worldUpdates(c.db); expect(world.volumes).toHaveLength(7); expect(world.volumes[0].href).toBe(`/updates/${content.slug}`); expect(world.volumes.slice(1).every(v => v.name === "Coming Soon")).toBe(true);
  const [publicPost]=await publicArticles(c.db);expect(publicPost.slug).toBe(content.slug);expect(publicPost).not.toHaveProperty("studentNote");expect(publicPost).not.toHaveProperty("createdBy");
  await c.db.update(studentProfiles).set({publicationStatus:"unpublished"}).where(eq(studentProfiles.id,profileId));expect(await publicArticles(c.db)).toHaveLength(0);
  await c.db.update(studentProfiles).set({publicationStatus:"published"}).where(eq(studentProfiles.id,profileId));
  const edited=await saveArticle(c.db,actor,{id:draft.id,version:published.version,action:"published",content:{...content,title:"Edited copy"}});
  expect(edited.studentApprovedAt).toBeNull();
  expect((await publicArticle(c.db, content.slug))?.title).toBe("Edited copy");
  expect((await studentStoriesForApproval(c.db, owner)).map(row => row.article.id)).toContain(edited.id);
  await expect(respondToStory(c.db, owner, { id: edited.id, version: edited.version, takedown: true, note: "Please take it down." })).resolves.toEqual({ saved: true });
  const [override] = await c.db.select().from(adminEvents).where(eq(adminEvents.action, "published_without_student_approval"));
  expect(override).toMatchObject({ actorUserId: actor, snapshot: { articleId: edited.id, version: edited.version } });
  await saveArticle(c.db, actor, { id: edited.id, version: edited.version + 1, action: "draft", content });
  const audit=await c.db.select().from(adminEvents);expect(audit.map(e=>e.action)).toContain("article_published");expect(audit.map(e=>e.action)).toContain("article_changes_requested");
  await expect(saveArticle(c.db,outsider,{action:"draft",content:{...content,slug:"forbidden"}})).rejects.toMatchObject({status:403});
});

test("staff can search published and unpublished profiles by name and publishing requires a public profile", async () => {
  const [unpublished] = await c.db.insert(studentProfiles).values({ ownerUserId: outsider }).returning();
  const results = await staffStoryProfiles(c.db, actor, { name: "synthetic UPDATES user" });
  expect(results).toContainEqual({ id: profileId, name: "Synthetic updates user 1", status: "published" });
  expect(results).toContainEqual({ id: unpublished.id, name: "Synthetic updates user 2", status: "unpublished" });
  expect(JSON.stringify(results)).not.toContain("@example.test");
  await expect(staffStoryProfiles(c.db, outsider, { name: "Synthetic" })).rejects.toMatchObject({ status: 403 });
  const content = {
    ...emptyArticle, category: "student_success", studentProfileId: unpublished.id,
    title: "A linked story", slug: "an-unpublished-profile-story", excerpt: "Fixture excerpt",
    bodyMarkdown: "Fixture body", authorDisplayName: "Fixture staff",
  };
  await expect(saveArticle(c.db, actor, { action: "published", content })).rejects.toThrow("The linked student must have a published profile.");
});

test("offline consent publishes, stays private, then links on verification and sign-in", async () => {
  const db = c.db;
  const id = randomUUID();
  const address = `story-${id}@algomau.ca`;
  const content = {
    ...emptyArticle, slug: "student-studio-journey", category: "student_success" as const,
    title: "Student studio journey", excerpt: "XR research and design",
    bodyMarkdown: `Design work. Contact: [email](mailto:${address}) 705-555-0109.`,
    authorDisplayName: "Staff editor", featuredPersonName: "Offline student", featuredPersonRole: "XR designer",
    consentSource: "Email, Nov 10 2026", featuredPersonEmail: address.toUpperCase(),
  };
  await expect(saveArticle(db, actor, { action: "published", content: { ...content, consentSource: "" } })).rejects.toBeTruthy();
  await expect(saveArticle(db, actor, { action: "published", content: { ...content, consentSource: address } })).rejects.toThrow("Record the source of the student's consent.");
  await expect(saveArticle(db, actor, { action: "published", content: { ...content, featuredPersonEmail: "other@example.test" } })).rejects.toMatchObject({ status: 422 });
  const saved = await saveArticle(db, actor, { action: "published", content });
  const [stored] = await db.select().from(articles).where(eq(articles.id, saved.id));
  expect(stored).toMatchObject({ featuredPersonEmail: address, consentRecordedBy: actor, studentApprovedAt: null });
  expect(stored.consentRecordedAt).toBeInstanceOf(Date);
  expect(Object.keys(saved)).not.toContain("featuredPersonEmail");
  expect(JSON.stringify(await staffArticles(db, actor))).not.toContain(address.toUpperCase());
  const initial = await publicArticle(db, content.slug);
  expect(initial?.student).toMatchObject({ id: null, name: "Offline student", headline: "XR designer" });
  expect(JSON.stringify(initial)).not.toMatch(/@algomau\.ca|mailto:|705-555-0109/i);
  const inquiry = await createContextualInquiry(db, { sourceType: "story", sourceId: saved.id,
    companyName: "Design Lab", contactName: "Employer", contactEmail: "employer@example.test",
    description: "We would like to discuss an XR research opportunity with the student.", website: "",
  });
  expect(inquiry?.id).toBeTruthy();
  expect((await db.select().from(inquiries).where(eq(inquiries.id, inquiry!.id)))[0]).toMatchObject({ sourceArticleId: saved.id, sourceUrl: "/updates/student-studio-journey" });

  await db.insert(authUsers).values({ id, name: "Verified student", email: `${id}@example.test` });
  const token = createVerificationToken();
  await db.insert(affiliationVerificationChallenges).values({
    userId: id, institutionalEmail: address, tokenHash: hashVerificationToken(token), expiresAt: new Date(Date.now() + 600_000),
  });
  await confirmAffiliationVerification({ db, userId: id, token, clientAddress: "127.0.0.1",
    config: { approvedDomains: new Set(["algomau.ca"]), ttlMinutes: 30, applicationBaseUrl: "http://localhost:3000", rateLimitSecret: "local-test-secret-that-is-at-least-32-characters" },
  });
  const [profile] = await db.select().from(studentProfiles).where(eq(studentProfiles.ownerUserId, id));
  expect((await studentStoriesForApproval(db, id)).map(row => row.article.id)).toContain(saved.id);
  expect((await publicArticle(db, content.slug))?.student?.id).toBeNull();
  await db.update(studentProfiles).set({ publicationStatus: "published", studentStatus: "current", headline: "Published role" }).where(eq(studentProfiles.id, profile.id));
  expect((await publicArticle(db, content.slug))?.student).toMatchObject({ id: profile.id, name: "Verified student", headline: "Published role" });

  const later = await saveArticle(db, actor, { action: "published", content: { ...content, slug: "later-student-story" } });
  const draft = await saveArticle(db, actor, { action: "draft", content: { ...content, slug: "matched-story-draft" } });
  await syncSignedInCredits(db, id);
  await syncSignedInCredits(db, id);
  const [matchedDraft] = await db.select().from(articles).where(eq(articles.id, draft.id));
  expect(matchedDraft).toMatchObject({ studentProfileId: profile.id, consentRecordedAt: null, version: 2 });
  const publishedDraft = await saveArticle(db, actor, { id: draft.id, version: 2, action: "published", content: {
    ...content, slug: "matched-story-draft", studentProfileId: profile.id,
  } });
  expect(publishedDraft).toMatchObject({ status: "published", studentApprovedAt: null });
  expect((await publicArticle(db, "later-student-story"))?.student?.id).toBe(profile.id);
  const [linked] = await db.select().from(articles).where(eq(articles.id, later.id));
  expect(linked).toMatchObject({ status: "published", studentApprovedAt: null, featuredPersonEmail: null, version: 2 });
  await expect(respondToStory(db, outsider, { id: later.id, version: 2, takedown: true, note: "Take down request." })).rejects.toMatchObject({ status: 403 });
  await expect(respondToStory(db, id, { id: later.id, version: 2, takedown: true, note: "Please take down the story." })).resolves.toEqual({ saved: true });
  expect((await publicArticle(db, "later-student-story"))?.student?.id).toBe(profile.id);
  const revised = await saveArticle(db, actor, { action: "published", id: later.id, version: 3,
    content: { ...content, slug: linked.slug, title: "A changed story", studentProfileId: profile.id },
  });
  expect(revised).toMatchObject({ status: "published", consentRecordedAt: null, studentApprovedAt: null });
  const audit = await db.select().from(adminEvents);
  expect(audit.map(event => event.action)).toEqual(expect.arrayContaining(["consent_recorded_offline", "article_profile_linked", "article_takedown_requested"]));
  expect(JSON.stringify(audit)).not.toMatch(/@algomau\.ca/i);
  expect(await db.select().from(studentAffiliations).where(eq(studentAffiliations.userId, id))).toHaveLength(1);
});
