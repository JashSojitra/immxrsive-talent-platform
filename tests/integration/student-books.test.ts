import "./setup";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
// These tests cover how student stories behave once the launch switch turns them on.
vi.mock("@/config/launch", async original => {
  const actual = await original<typeof import("@/config/launch")>();
  return { ...actual, launch: { ...actual.launch, showStudentStories: true } };
});
vi.mock("server-only", () => ({}));
import { createDatabase } from "@/db/client";
import * as s from "@/db/schema";
import { emptyArticle } from "@/updates/policy";
import { publicArticles, saveArticle, staffArticles } from "@/updates/service";
import { worldUpdates } from "@/updates/world";
import { storyPosts } from "@/updates/world-content";
import { queryPublicStudentProfile } from "@/db/queries/student-profile";
import { linkVerifiedStories } from "@/updates/story-links";
import { staffPeople } from "@/updates/people";
const c = createDatabase(process.env.TEST_DATABASE_URL!); const actor = randomUUID(); let mainProfile: string;
beforeAll(async () => {
  await migrate(c.db, { migrationsFolder: "drizzle" });
  await c.db.insert(s.authUsers).values({ id: actor, name: "Book editor", email: `${actor}@example.test` });
  await c.db.insert(s.studioRoles).values({ userId: actor, role: "xr_admin" });
  mainProfile = await profile("Book student");
});
afterAll(() => c.client.end());
async function profile(name: string) { const user = randomUUID(); await c.db.insert(s.authUsers).values({ id: user, name, email: `${user}@example.test` }); const [p] = await c.db.insert(s.studentProfiles).values({ ownerUserId: user, publicationStatus: "published", studentStatus: "current", headline: "XR developer" }).returning(); return p.id; }
const content = (slug: string) => ({ ...emptyArticle, title: slug, slug, excerpt: "Published highlight excerpt", bodyMarkdown: "Approved public text.", authorDisplayName: "Staff" });
test("one book per student retains all highlights before applying the seven-student limit", async () => {
  for (let i = 0; i < 10; i++) await c.db.insert(s.articles).values({ ...withoutTags(content(`multi-${i}`)), category: "student_success", status: "published", studentProfileId: mainProfile, studentApprovedAt: new Date(), publishedAt: new Date(Date.now() - i * 1000), createdBy: actor, updatedBy: actor });
  for (let i = 0; i < 8; i++) { const id = await profile(`Other ${i}`); await c.db.insert(s.articles).values({ ...withoutTags(content(`other-${i}`)), category: "student_success", status: "published", studentProfileId: id, studentApprovedAt: new Date(), publishedAt: new Date("2026-01-01"), createdBy: actor, updatedBy: actor }); }
  const { volumes } = await worldUpdates(c.db); expect(volumes).toHaveLength(7); expect(new Set(volumes.map(v => v.key)).size).toBe(7);
  expect(volumes[0].profileHref).toBe(`/students/${mainProfile}`); expect(volumes[0].highlights).toHaveLength(10); expect(volumes[0].highlights![0].href).toBe("/updates/multi-0");
  expect(storyPosts(await publicArticles(c.db, "student_success")).filter(p => p.student?.id === mainProfile)).toHaveLength(1);
});
test("tagged news and events appear in books and Featured in, while remaining on the Newsstand", async () => {
  const news = await saveArticle(c.db, actor, { action: "published", content: { ...content("tagged-news"), taggedStudents: [{ profileId: mainProfile }] } });
  await saveArticle(c.db, actor, { action: "published", content: { ...content("tagged-event"), category: "event", taggedStudents: [{ profileId: mainProfile }] } });
  await saveArticle(c.db, actor, { action: "draft", content: { ...content("hidden-tagged-news"), taggedStudents: [{ profileId: mainProfile }] } });
  let data = await worldUpdates(c.db); const book = data.volumes.find(v => v.profileHref === `/students/${mainProfile}`)!;
  expect(book.highlights).toContainEqual(expect.objectContaining({ href: "/updates/tagged-news", category: "news", title: "tagged-news", excerpt: "Published highlight excerpt" }));
  expect(book.highlights).toContainEqual(expect.objectContaining({ href: "/updates/tagged-event", category: "event" })); expect(JSON.stringify(data)).not.toContain("hidden-tagged-news");
  expect(data.papers.map(p => p.href)).toContain("/updates/tagged-news"); expect(data.papers.map(p => p.href)).toContain("/updates/tagged-event");
  expect((await queryPublicStudentProfile(c.db, mainProfile))?.featuredIn?.map(p => p.href)).toEqual(["/updates/tagged-event", "/updates/tagged-news"]);
  await saveArticle(c.db, actor, { id: news.id, version: news.version, action: "published", content: { ...content("tagged-news"), taggedStudents: [] } });
  expect((await queryPublicStudentProfile(c.db, mainProfile))?.featuredIn?.some(p => p.href === "/updates/tagged-news")).toBe(false);
  data = await worldUpdates(c.db); expect(data.papers.some(p => p.href === "/updates/tagged-news")).toBe(true);
  await c.db.update(s.studentProfiles).set({ publicationStatus: "unpublished" }).where(eq(s.studentProfiles.id, mainProfile));
  expect((await publicArticles(c.db, "updates")).find(p => p.slug === "tagged-event")?.taggedStudents).toEqual([]);
  await c.db.update(s.studentProfiles).set({ publicationStatus: "published" }).where(eq(s.studentProfiles.id, mainProfile));
});
test("featured-person identity groups highlights and tags without publishing private matching data", async () => {
  const email = "book-person@algomau.ca";
  const offline = { ...content("offline-one"), category: "student_success", featuredPersonName: "Featured student", featuredPersonRole: "Designer", featuredPersonEmail: email.toUpperCase(), consentSource: "Recorded permission" };
  const first = await saveArticle(c.db, actor, { action: "published", staffEmailConsent: true, content: offline });
  const second = await saveArticle(c.db, actor, { action: "published", staffEmailConsent: true, content: { ...offline, title: "Second highlight", slug: "offline-two" } });
  expect(second.featuredPersonId).toBe(first.featuredPersonId);
  await saveArticle(c.db, actor, { action: "published", staffEmailConsent: true, content: { ...content("offline-tag-news"), taggedStudents: [{ featuredPersonId: first.featuredPersonId, name: "Featured student", role: "Designer", mediaId: null, consentSource: "News permission" }] } });
  await saveArticle(c.db, actor, { action: "draft", staffEmailConsent: true, content: { ...offline, title: "Secret draft", slug: "secret-draft", featuredPersonId: first.featuredPersonId, featuredPersonName: "Unpublished identity" } });
  const books = (await worldUpdates(c.db)).volumes; const book = books.find(v => v.key === `person:${first.featuredPersonId}`)!;
  expect(book.highlights).toHaveLength(3); expect(book.name).toBe("Featured student"); expect(JSON.stringify(books)).not.toContain(email); expect(JSON.stringify(books)).not.toContain("Unpublished identity"); expect(JSON.stringify(books)).not.toContain("identityKey");
  expect(JSON.stringify(await staffArticles(c.db, actor))).not.toContain(email); expect(JSON.stringify(await staffPeople(c.db, actor))).not.toContain(email);
  const user = randomUUID(); await c.db.insert(s.authUsers).values({ id: user, name: "Linked featured student", email: `${user}@example.test` }); await c.db.insert(s.studentAffiliations).values({ userId: user, institutionalEmail: email, verifiedAt: new Date() });
  await c.db.transaction(tx => linkVerifiedStories(tx, user));
  const [p] = await c.db.select().from(s.studentProfiles).where(eq(s.studentProfiles.ownerUserId, user)); await c.db.update(s.studentProfiles).set({ publicationStatus: "published", studentStatus: "current" }).where(eq(s.studentProfiles.id, p.id));
  const linked = (await worldUpdates(c.db)).volumes.filter(v => v.profileHref === `/students/${p.id}`); expect(linked).toHaveLength(1); expect(linked[0].highlights).toHaveLength(3);
  expect((await queryPublicStudentProfile(c.db, p.id))?.featuredIn?.map(p => p.href)).toContain("/updates/offline-tag-news");
});
test("tagging validates consent and authorization, and the new tables deny API roles", async () => {
  await expect(saveArticle(c.db, actor, { action: "published", content: { ...content("no-consent"), taggedStudents: [{ name: "Missing consent", role: "", mediaId: null, consentSource: "" }] } })).rejects.toBeDefined();
  const outsider = randomUUID(); await c.db.insert(s.authUsers).values({ id: outsider, name: "No access", email: `${outsider}@example.test` });
  await expect(saveArticle(c.db, outsider, { action: "published", content: content("unauthorized") })).rejects.toMatchObject({ status: 403 });
  const rows = await c.db.execute(sql`select relname, relrowsecurity, has_table_privilege('anon', oid, 'SELECT') as anon_read from pg_class where relname in ('featured_people','article_students')`);
  expect(rows).toHaveLength(2); for (const row of rows) { expect(row.relrowsecurity).toBe(true); expect(row.anon_read).toBe(false); }
});

function withoutTags(value: ReturnType<typeof content>) { const { taggedStudents: _tags, ...row } = value; void _tags; return row; }

test("same-name featured people stay distinct unless staff reuse the selected person", async () => {
  const input = { ...content("same-name-one"), category: "student_success", featuredPersonName: "Shared display name", consentSource: "Recorded consent" };
  const first = await saveArticle(c.db, actor, { action: "published", staffEmailConsent: true, content: input });
  const second = await saveArticle(c.db, actor, { action: "published", staffEmailConsent: true, content: { ...input, slug: "same-name-two" } });
  expect(first.featuredPersonId).not.toBe(second.featuredPersonId);
  const third = await saveArticle(c.db, actor, { action: "published", staffEmailConsent: true, content: { ...input, slug: "same-name-three", featuredPersonId: first.featuredPersonId } });
  expect(third.featuredPersonId).toBe(first.featuredPersonId);
  const books = (await worldUpdates(c.db)).volumes.filter(v => v.name === "Shared display name");
  expect(books).toHaveLength(2); expect(books.map(b => b.highlights!.length).sort()).toEqual([1, 2]);
});
