import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { createDatabase } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { launch } from "../../src/config/launch";

const origin = "http://127.0.0.1:3100";
const blockedContact = /[\w.+-]+(?:@|&#64;|&#x40;|%40)[\w.-]+\.[a-z]{2,}|mailto:|705-555-0109/i;

test("offline story publishing and every public application route keep student contact private", async ({ page, browser }) => {
  test.skip(!launch.showStudentStories, "Student stories are switched off for launch (src/config/launch.ts).");
  test.setTimeout(120_000);
  page.setDefaultTimeout(8000);
  const connection = createDatabase(process.env.TEST_DATABASE_URL!);
  const db = connection.db;
  const suffix = randomUUID();
  const address = `offline-${suffix}@algomau.ca`;
  const title = "Building an XR studio";
  const slug = `building-an-xr-studio-${suffix}`;
  const publicContext = await browser.newContext({ viewport: page.viewportSize() ?? undefined, reducedMotion: "reduce" });
  const visitor = await publicContext.newPage();
  let staffId: string | undefined;
  let profileId: string | undefined;
  let partnerId: string | undefined;
  try {
    const auth = betterAuth({
      baseURL: origin, secret: "browser-test-secret-with-at-least-thirty-two-characters",
      database: drizzleAdapter(db, { provider: "pg", schema: {
        user: schema.authUsers, session: schema.authSessions, account: schema.authAccounts, verification: schema.authVerifications,
      } }),
      emailAndPassword: { enabled: true }, advanced: { cookiePrefix: "immxrsive" },
    });
    const signUp = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ name: "Fixture story administrator", email: `staff-${suffix}@example.test`, password: "local-browser-stories-password" }),
    }));
    expect(signUp.status).toBe(200);
    const { user } = await signUp.json();
    staffId = user.id;
    await db.insert(schema.studioRoles).values({ userId: user.id, role: "xr_admin" });
    const cookie = signUp.headers.getSetCookie().find(value => value.includes("session_token="))!.split(";")[0];
    const split = cookie.indexOf("=");
    await page.context().addCookies([{ name: cookie.slice(0, split), value: cookie.slice(split + 1), url: origin, httpOnly: true, sameSite: "Lax" }]);

    await page.goto("/admin/updates/new");
    await page.getByRole("combobox", { name: /^Category/ }).selectOption("student_success");
    await page.getByRole("checkbox", { name: "Student not on the platform yet" }).check();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Slug", { exact: true }).fill(slug);
    await page.getByLabel("Excerpt (up to 200 characters)").fill("From coursework to real design practice.");
    await page.getByLabel("Author display name").fill("Fixture story editor");
    await page.getByLabel("Student name", { exact: true }).fill("Student without a platform profile");
    await page.getByLabel("One-line role").fill("XR design researcher");
    await page.getByLabel("Private Algoma email").fill(address.toUpperCase());
    await page.getByLabel("Body (Markdown)").fill(`The team built a useful prototype. [Email](mailto:${address}) or call 705-555-0109.`);
    const publish = page.getByRole("button", { name: "Publish", exact: true });
    const consent = page.getByRole("checkbox", { name: /Consent handled by staff via email/ });
    await expect(consent).toBeChecked();
    await consent.uncheck();
    await publish.click();
    await expect(page.getByRole("group", { name: "Post details" }).getByRole("alert")).toContainText("before publishing");
    await consent.check();
    const upload = page.getByRole("group", { name: "Student story photo" });
    await upload.locator("input[type=file]").setInputFiles({
      name: "synthetic-story-photo.png", mimeType: "image/png",
      buffer: await sharp({ create: { width: 700, height: 580, channels: 3, background: "#582c83" } }).png().toBuffer(),
    });
    const imageResponse = page.waitForResponse(response => response.url().endsWith("/api/media") && response.request().method() === "POST");
    await upload.getByRole("button", { name: "Upload image" }).click();
    const image = await imageResponse;
    expect(image.status()).toBe(201);
    const { id: photoId, width, height } = await image.json();
    expect([width, height]).toEqual([512, 512]);
    expect((await visitor.request.get(`${origin}/media/${photoId}`)).status()).toBe(404);
    await expect(page.getByAltText("Current story photo")).toBeVisible();
    const publishing = page.waitForResponse(response => response.url().endsWith("/api/admin/articles") && response.request().method() === "POST");
    await publish.click();
    const published = await publishing;
    expect(published.status()).toBe(200);
    expect(await published.text()).not.toContain(address);
    // Simulate an older row that predates contact filtering on staff saves.
    await db.update(schema.articles).set({
      excerpt: `From coursework to real design practice. ${address}`,
      bodyMarkdown: `The team built a prototype. [Email](mailto:${address}) or call 705-555-0109.`,
    }).where(eq(schema.articles.slug, slug));

    const [partner] = await db.insert(schema.partnerCompanies).values({
      status: "published",
      content: { name: "Fixture design partner", website: "", description: `Private contact ${address}`, sector: "XR", location: "Ontario" },
    }).returning();
    partnerId = partner.id;
    const profileOwner = randomUUID();
    await db.insert(schema.authUsers).values({ id: profileOwner, name: "Fixture privacy profile", email: `${suffix}@example.test` });
    await db.insert(schema.studentAffiliations).values({ userId: profileOwner, institutionalEmail: `verified-${suffix}@algomau.ca`, verifiedAt: new Date() });
    const [profile] = await db.insert(schema.studentProfiles).values({
      ownerUserId: profileOwner, headline: "XR researcher", biography: `Send a message to ${address}`, publicationStatus: "published", studentStatus: "current", showProfessionalLinks: true,
    }).returning();
    profileId = profile.id;
    await db.insert(schema.studentProfileLinks).values([
      { profileId, linkType: "linkedin", label: "LinkedIn", url: "https://www.linkedin.com/in/private-story-fixture", displayOrder: 0 },
      { profileId, linkType: "github", label: "GitHub", url: "https://github.com/public-story-fixture", displayOrder: 1 },
      { profileId, linkType: "portfolio", label: "Portfolio", url: "https://portfolio.example.test", displayOrder: 2 },
    ]);

    for (const path of [
      "/", "/talent", "/students/S01", `/students/${profileId}`, "/projects", "/projects/P01", "/showcase",
      "/partners", `/partners/${partnerId}`, "/updates", `/updates/${slug}`, "/contact", `/contact?story=${slug}`,
      "/inquiry/student/S01", `/inquiry/student/${profileId}`, "/inquiry/project/P01", `/inquiry/partner/${partnerId}`,
      "/world?list", "/student/sign-in", "/admin/sign-in", "/missing-public-route",
    ]) {
      const response = await visitor.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(/^\/(talent|projects|partners|missing-public-route)$|^\/(partners\/|inquiry\/(student|partner)\/)/.test(path) ? 404 : 200);
      // Encoded npm scopes in generated JavaScript chunk names are not addresses.
      const html = (await response!.text()).replace(/\/_next\/static\/chunks\/[\w.%~-]+\.js\b/g, "");
      expect(html, path).not.toMatch(blockedContact);
      if (["/", "/updates"].includes(path)) {
        const story = visitor.getByRole("article").filter({ hasText: title });
        await expect(story.getByText("Student without a platform profile", { exact: false })).toBeVisible();
        await expect(story.locator(`img[src="/media/${photoId}"]`)).toBeVisible();
      }
      if (path === `/updates/${slug}`) {
        await expect(visitor.getByRole("link", { name: "Ask ImmXrsive to connect you" })).toHaveAttribute("href", `/contact?story=${slug}`);
        await expect(visitor.getByRole("link", { name: "View portfolio" })).toHaveCount(0);
        await expect(visitor.locator('meta[property="og:image"]')).toHaveAttribute("content", new RegExp(`/media/${photoId}$`));
      }
      if (path === `/students/${profileId}`) {
        expect(await visitor.content()).not.toContain("private-story-fixture");
        await expect(visitor.locator('a[href="https://github.com/public-story-fixture"]')).toBeVisible();
        await expect(visitor.locator('a[href="https://portfolio.example.test"]')).toBeVisible();
      }
      if (path === `/contact?story=${slug}`) {
        await expect(visitor.getByRole("heading", { name: title })).toBeVisible();
        await expect(visitor.getByLabel("Inquiry description")).toHaveValue(new RegExp(title));
      }
    }
    for (const path of ["/sitemap.xml", "/updates/rss.xml", "/api/world/stories", "/api/v1/talent", "/api/v1/skills", `/api/v1/students/${profileId}`, "/api/v1/projects/P01"]) {
      const response = await visitor.request.get(`${origin}${path}`);
      expect(response.ok(), path).toBe(true);
      const body = await response.text();
      expect(body, path).not.toMatch(blockedContact);
      expect(body, path).not.toContain("private-story-fixture");
      if (path === "/updates/rss.xml") expect(body).toContain(`/media/${photoId}`);
      if (path === "/api/world/stories") {
        expect(JSON.parse(body)).toContainEqual(expect.objectContaining({
          name: "Student without a platform profile", role: "XR design researcher", photoUrl: `/media/${photoId}`, profileHref: null,
        }));
      }
    }
    await visitor.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
        return String(args[0]).startsWith("webgl") ? null : original.apply(this, args);
      } as typeof original;
    });
    await visitor.goto(`${origin}/world/stories-shelf.html`);
    const book = visitor.locator("#static-fallback .fallback-book").filter({ hasText: "Student without a platform profile" });
    await expect(book.getByRole("img")).toHaveAttribute("src", `/media/${photoId}`);
    expect(await visitor.content()).not.toMatch(blockedContact);
  } finally {
    if (staffId) await db.update(schema.articles).set({ status: "archived" }).where(eq(schema.articles.createdBy, staffId));
    if (profileId) await db.update(schema.studentProfiles).set({ publicationStatus: "unpublished" }).where(eq(schema.studentProfiles.id, profileId));
    if (partnerId) await db.delete(schema.partnerCompanies).where(eq(schema.partnerCompanies.id, partnerId));
    await publicContext.close();
    await connection.client.end();
  }
});
