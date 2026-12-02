import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import sharp from "sharp";
import { eq, inArray } from "drizzle-orm";
import { createDatabase } from "../../src/db/client";
import * as s from "../../src/db/schema";
import { launch } from "../../src/config/launch";
const origin = "http://127.0.0.1:3100";
test("profile geometry, circular avatars, skill entry and published story frames", async ({ page }, info) => {
  test.setTimeout(180_000);
  const c = createDatabase(process.env.TEST_DATABASE_URL!);
  const suffix = randomUUID();
  const shots = "docs/design/screenshots/profile-and-stories-polish";
  await mkdir(shots, { recursive: true });
  const articleIds: string[] = [];
  let owner = "";
  try {
    const auth = betterAuth({ baseURL: origin, secret: "browser-test-secret-with-at-least-thirty-two-characters", database: drizzleAdapter(c.db, { provider: "pg", schema: { user: s.authUsers, session: s.authSessions, account: s.authAccounts, verification: s.authVerifications } }), emailAndPassword: { enabled: true }, advanced: { cookiePrefix: "immxrsive" } });
    const signup = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: "Morgan Chen", email: `polish-${suffix}@example.test`, password: "browser-polish-disposable-password" }) }));
    expect(signup.status).toBe(200); owner = (await signup.json()).user.id;
    const cookie = signup.headers.getSetCookie().find(v => v.includes("session_token="))!.split(";")[0]; const split = cookie.indexOf("=");
    await page.context().addCookies([{ name: cookie.slice(0, split), value: cookie.slice(split + 1), url: origin, httpOnly: true, sameSite: "Lax" }]);
    await c.db.insert(s.studentAffiliations).values({ userId: owner, institutionalEmail: `polish-${suffix}@algomau.ca`, verifiedAt: new Date() });
    await c.db.insert(s.studioRoles).values({ userId: owner, role: "xr_admin" });
    const bytes = await sharp(Buffer.from('<svg width="240" height="240"><rect width="240" height="240" fill="#582c83"/><circle cx="120" cy="90" r="45" fill="#f4f0e8"/><path d="M40 240v-35a80 80 0 0 1 160 0v35" fill="#e31c79"/></svg>')).png().toBuffer();
    const [photo] = await c.db.insert(s.mediaAssets).values({ ownerUserId: owner, kind: "avatar", mime: "image/png", width: 240, height: 240, byteSize: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), bytes }).returning();
    const [profile] = await c.db.insert(s.studentProfiles).values({ ownerUserId: owner, publicationStatus: "published", updatedAt: new Date(), avatarMediaId: photo.id, headline: "Creative developer building thoughtful immersive experiences", biography: "I combine spatial design and software engineering to build accessible experiences for learning and play.", program: "Computer Science", studentStatus: "current", showEducation: true, showExperience: true }).returning();
    const [python] = await c.db.select().from(s.skills).where(eq(s.skills.name, "Python"));
    await c.db.insert(s.studentProfileSkills).values({ profileId: profile.id, skillId: python.id, displayOrder: 0 });
    await c.db.insert(s.studentProfileEducation).values({ profileId: profile.id, title: "BSc Computer Science", organisation: "Algoma University", location: "Sault Ste. Marie, ON", start: "2023-09", end: "Present", description: "- Software engineering and interactive systems\n\u2022 Collaborative design projects", displayOrder: 0 });
    await c.db.insert(s.studentProfileExperience).values({ profileId: profile.id, title: "XR Developer", organisation: "Immersive Design Lab", location: "Toronto, ON", start: "2025-05", end: "2026-08", description: "- Built accessible training prototypes\n\u2022 Tested interactions with students", displayOrder: 0 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const width = info.project.name === "desktop" ? 1440 : 390;
    for (const preset of ["spatial", "editorial", "minimal"]) {
    await c.db.update(s.studentProfiles).set({ presentationPreset: preset }).where(eq(s.studentProfiles.id, profile.id));
    for (const w of info.project.name === "desktop" ? [1280, 1440, 1920] : [390]) {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 1000 });
      await page.goto(`/students/${profile.id}`); await page.evaluate(() => document.fonts.ready);
      // The floating collaboration button is fixed to the viewport and can overlap the header on narrow screens.
      await page.addStyleTag({ content: "[data-floating-collaboration]{visibility:hidden !important}" });
      await expect(page.getByRole("heading", { name: "Morgan Chen", exact: true })).toBeVisible();
      // Small text anti-aliasing differs slightly between Chromium builds; layout or font regressions still exceed 4%.
      if (preset === "spatial") await expect(page.locator('section[aria-labelledby="student-name"]')).toHaveScreenshot(`profile-header-${w}.png`, { animations: "disabled", maxDiffPixelRatio: 0.04 });
      const geometry = await page.locator('[data-profile-index]').evaluate(element => {
        const label = element.querySelector("strong")!; const bounds = label.getBoundingClientRect(); const line = Number.parseFloat(getComputedStyle(label).lineHeight);
        const lead = document.querySelector('[data-profile-lead]')!.getBoundingClientRect();
        return { lines: bounds.height / line, clear: bounds.bottom <= lead.top, overflow: document.documentElement.scrollWidth > innerWidth };
      });
      expect(geometry.lines).toBeLessThan(1.1); expect(geometry.clear).toBe(true); expect(geometry.overflow).toBe(false);
      const avatar = page.locator('img.ui-avatar').first(); const box = await avatar.boundingBox(); expect(box).not.toBeNull(); expect(Math.abs(box!.width - box!.height)).toBeLessThan(1);
      await expect(avatar).toHaveCSS("object-fit", "cover"); await expect(avatar).toHaveCSS("border-radius", "50%");
      await expect(page.getByText("Built accessible training prototypes", { exact: true })).toBeAttached();
      if (w === width && preset === "spatial") await page.screenshot({ path: `${shots}/profile-${w}.png`, fullPage: true });
    }
    }
    await c.db.update(s.studentProfiles).set({ presentationPreset: "spatial" }).where(eq(s.studentProfiles.id, profile.id));
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto("/student/profile/edit");
    const skills = page.getByRole("combobox", { name: "Skills", exact: true });
    await skills.fill("py"); await skills.press("Enter"); await expect(page.getByRole("button", { name: "Remove Python" })).toHaveCount(1);
    await skills.fill("Spatial Interfaces"); await skills.press("Enter"); await expect(page.getByRole("button", { name: "Remove Spatial Interfaces" })).toBeVisible();
    await skills.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/editor-${width}.png` });
    await page.getByRole("button", { name: "Save changes", exact: true }).click(); await expect(page.getByText("Published profile changes saved.")).toBeVisible();
    await page.goto("/student/projects/new");
    await page.getByRole("combobox", { name: "Project technologies", exact: true }).fill("Spatial Interfaces");
    await expect(page.getByRole("option", { name: "Spatial Interfaces", exact: true })).toBeVisible();
    expect((await page.goto("/talent?q=Morgan%20Chen"))?.status()).toBe(404);
    // Newest published story wins; drafts never appear in frames or shelf.
    for (const [index, status] of (["published", "published", "draft"] as const).entries()) {
      const [article] = await c.db.insert(s.articles).values({ slug: `polish-story-${index}-${suffix}`, title: `Fixture success story ${index}`, category: "student_success", status, excerpt: "Building useful immersive experiences.", bodyMarkdown: "A synthetic story for browser verification.", studentProfileId: profile.id, studentApprovedAt: new Date(), publishedAt: new Date(Date.now() + index * 1000), authorDisplayName: "Fixture editor", createdBy: owner, updatedBy: owner }).returning(); articleIds.push(article.id);
    }
    if (launch.showStudentStories) {
    const volumes = await (await page.request.get("/api/world/stories")).json(); expect(volumes[0].href).toBe(`/updates/polish-story-1-${suffix}`); expect(volumes[0].highlights.map((h: { href: string }) => h.href)).toEqual([`/updates/polish-story-1-${suffix}`, `/updates/polish-story-0-${suffix}`]); expect(volumes[1].href).toBeNull(); expect(JSON.stringify(volumes)).not.toContain(`polish-story-2-${suffix}`);
    await page.goto("/world");
    const enter = page.getByRole("button", { name: "Enter the world" }); const fallback = page.getByRole("heading", { level: 1, name: "ImmXrsive World" });
    await expect(enter.or(fallback)).toBeVisible({ timeout: 60_000 });
    if (await enter.isVisible()) {
      await enter.click(); await page.getByRole("button", { name: "Places", exact: true }).click();
      await page.getByRole("navigation", { name: "Places", exact: true }).getByRole("button", { name: /Stories House/ }).click();
      await expect(page.getByRole("button", { name: /Enter Stories House/ })).toBeVisible({ timeout: 30_000 });
      await page.getByRole("button", { name: "Places", exact: true }).click();
      const frame = page.getByRole("link", { name: "Stories House frame 1: Morgan Chen" }); await expect(frame).toHaveAttribute("href", volumes[0].href); await frame.focus();
      await page.screenshot({ path: `${shots}/world-${width}.png` }); await page.keyboard.press("Enter"); await expect(page).toHaveURL(new RegExp(`polish-story-1-${suffix}$`));
    } else { await fallback.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/world-${width}.png`, fullPage: true }); await page.getByText("Open highlights").first().click(); await page.getByRole("link", { name: /Read the full story/ }).first().click(); await expect(page).toHaveURL(new RegExp(`polish-story-1-${suffix}$`)); }
    await page.goto("/world?list"); await expect(page.getByRole("list", { name: "Student stories" })).toContainText("Morgan Chen");
    } else expect(JSON.stringify(await (await page.request.get("/api/world/stories")).json())).not.toContain(`polish-story-`);
    await page.goto("/admin/skills"); await expect(page.getByRole("heading", { name: "Skills", exact: true })).toBeVisible(); await expect(page.getByRole("group", { name: /Spatial Interfaces/ })).toBeVisible();
    await page.screenshot({ path: `${shots}/admin-skills-${width}.png`, fullPage: true });
  } finally {
    if (articleIds.length) await c.db.update(s.articles).set({ status: "archived" }).where(inArray(s.articles.id, articleIds));
    if (owner) await c.db.update(s.studentProfiles).set({ publicationStatus: "unpublished" }).where(eq(s.studentProfiles.ownerUserId, owner));
    await c.client.end();
  }
});
