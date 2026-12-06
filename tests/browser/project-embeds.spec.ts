import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { betterAuth } from "better-auth";
import { eq, inArray } from "drizzle-orm";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createDatabase } from "../../src/db/client";
import * as s from "../../src/db/schema";
import { importFixtureData } from "../../src/fixtures/import";
import { loadFixtureSource } from "../../src/fixtures/load";
import { validateFixtureData } from "../../src/fixtures/schema";

// Full student self-service flow against the local test server and database only.
// The demo targets are the real public SYNC and Canon DNA deployments (read-only).
const origin = "http://127.0.0.1:3100";
const canon = "https://canon-dna.vercel.app/";
const sync = "https://project-sync-phi-ebon.vercel.app/";
const shots = process.env.EMBED_SCREENSHOT_DIR;
if (shots) mkdirSync(shots, { recursive: true });
const shot = async (target: Page | Locator, name: string) => { if (shots) await target.screenshot({ path: join(shots, `${name}.png`) }); };

test("a verified student adds a repository and live demo, tests the embed, publishes, and staff enable the full player", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "This flow creates its own phone context.");
  test.setTimeout(240_000);
  try { await fetch(canon, { method: "HEAD", signal: AbortSignal.timeout(8000) }); } catch { test.skip(true, "The public demo deployments are unreachable from this machine."); }
  const connection = createDatabase(process.env.TEST_DATABASE_URL!); const db = connection.db;
  const users: string[] = []; let projectId: string | undefined; let staff: BrowserContext | undefined; let phone: BrowserContext | undefined;
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  try {
    await importFixtureData(db, validateFixtureData(await loadFixtureSource()));
    const auth = betterAuth({ baseURL: origin, secret: "browser-test-secret-with-at-least-thirty-two-characters", database: drizzleAdapter(db, { provider: "pg", schema: { user: s.authUsers, session: s.authSessions, account: s.authAccounts, verification: s.authVerifications } }), emailAndPassword: { enabled: true }, advanced: { cookiePrefix: "immxrsive" } });
    async function signIn(context: BrowserContext, label: string) {
      const response = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: label, email: `embeds-${Date.now()}-${Math.random()}@example.test`, password: "browser-only-embeds-password" }) }));
      expect(response.status).toBe(200); const { user } = await response.json() as { user: { id: string } }; users.push(user.id);
      const raw = response.headers.getSetCookie().find(c => c.split("=", 1)[0].includes("session_token"))!;
      const cookie = raw.split(";", 1)[0]; const i = cookie.indexOf("=");
      await context.addCookies([{ name: cookie.slice(0, i), value: cookie.slice(i + 1), url: origin, httpOnly: true, sameSite: "Lax" }]);
      return user.id;
    }
    // Verified student test account.
    const student = await signIn(page.context(), "Embed Test Student");
    await db.insert(s.studentAffiliations).values({ userId: student, institutionalEmail: `${student}@algomau.ca`, verifiedAt: new Date() });
    await db.insert(s.studentProfiles).values({ ownerUserId: student, publicationStatus: "unpublished", studentStatus: "current", headline: "Synthetic", biography: "Synthetic embed QA profile", program: "Computing" });

    // The guide is reachable from My Projects and Add Project, and from the footer.
    await page.goto("/student/projects");
    await page.getByRole("link", { name: "How to add a project" }).click();
    await expect(page).toHaveURL(/\/help\/projects$/);
    await expect(page.getByRole("heading", { name: "2. Put your project online" })).toBeVisible();
    for (const id of ["repository", "deploy", "find-url", "configure", "no-embed", "media", "publish"]) await expect(page.locator(`section#${id}`)).toHaveCount(1);
    expect((await page.request.get("/help/projects")).headers()["x-frame-options"]).toBe("DENY");
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Help & resources" })).toBeVisible();
    await shot(page, "01-help-guide");

    await page.goto("/student/projects/new");
    await expect(page.getByRole("link", { name: "Read the step-by-step guide" })).toHaveAttribute("href", "/help/projects");
    await page.getByLabel("Project title", { exact: true }).fill("Canon DNA (embed QA)");
    await page.getByLabel("Short description").fill("Synthetic local test record for the embed workflow.");
    await page.getByLabel("Domain / type").fill("Web application");
    await page.getByRole("button", { name: "Add repository", exact: true }).click();
    await page.getByLabel("Repository 1 URL").fill("https://github.com/JashSojitra/canon-dna");
    // A repository pasted as the demo is caught in plain words, and Test embed explains the refusal.
    await page.getByLabel("Live demo URL (optional)").fill("https://github.com/JashSojitra/canon-dna");
    await expect(page.getByRole("note")).toContainText("looks like a GitHub repository page");
    await page.getByRole("button", { name: "Test embed" }).click();
    await expect(page.getByText("This site refuses to be shown inside other websites.")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTitle("Embed test preview")).toHaveCount(0);
    await shot(page.locator("#live-demo"), "02-test-embed-refused");
    await page.getByLabel("Live demo URL (optional)").fill(canon);
    await expect(page.getByText("The link changed. Test it again")).toBeVisible();
    await page.getByLabel("How visitors see your demo").selectOption("embed");
    await page.getByRole("button", { name: "Test embed" }).click();
    await expect(page.getByText("It can be embedded.")).toBeVisible({ timeout: 20_000 });
    const preview = page.getByTitle("Embed test preview");
    await expect(preview).toHaveAttribute("sandbox", "allow-scripts");
    await expect(page.frameLocator('iframe[title="Embed test preview"]').getByText("CANON DNA").first()).toBeVisible({ timeout: 20_000 });
    await shot(page.locator("#live-demo"), "03-test-embed-preview");

    const created = page.waitForResponse(r => r.url().endsWith("/api/v1/student/projects") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Create project", exact: true }).click();
    const response = await created; expect(response.status()).toBe(201); projectId = (await response.json()).project.id;
    await expect(page).toHaveURL(`${origin}/student/projects/${projectId}/edit`);
    await expect(page.getByLabel("Live demo URL (optional)")).toHaveValue(canon);
    await expect(page.getByLabel("How visitors see your demo")).toHaveValue("embed");
    await page.getByRole("link", { name: "Preview saved project" }).click();
    await expect(page).toHaveURL(/\/preview$/); await page.goto(`${page.url()}?autoplay=0`);
    await page.getByRole("button", { name: "Play Demo / Launch Experience" }).click();
    await expect(page.getByTitle("Canon DNA (embed QA) playable demo")).toHaveAttribute("sandbox", "allow-scripts");
    await page.goto(`/student/projects/${projectId}/edit`);
    page.once("dialog", d => void d.accept());
    await page.getByRole("button", { name: "Publish project" }).click();
    await expect(page.getByRole("status", { name: "Project feedback" })).toHaveText("Project published.");

    // Visitors: standard player, Fullscreen, Open Externally always visible.
    const visitor = page;
    const publicPage = await visitor.request.get(`/projects/${projectId}`);
    expect(publicPage.headers()["permissions-policy"]).toContain("xr-spatial-tracking=*");
    expect(publicPage.headers()["permissions-policy"]).toContain("camera=()");
    await visitor.goto(`/projects/${projectId}?autoplay=0`);
    await expect(visitor.getByRole("link", { name: /Open Externally/ })).toHaveAttribute("href", canon);
    await visitor.getByRole("button", { name: "Play Demo / Launch Experience" }).click();
    const frame = visitor.getByTitle("Canon DNA (embed QA) playable demo");
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    await expect(visitor.frameLocator("iframe").getByText("CANON DNA").first()).toBeVisible({ timeout: 20_000 });
    await expect(visitor.getByRole("button", { name: "Fullscreen" })).toBeVisible();
    await shot(visitor.locator("section[aria-labelledby=project-demo-title]"), "04-public-standard-player");
    await visitor.getByRole("button", { name: "Fullscreen" }).click();
    await expect.poll(() => visitor.evaluate(() => document.fullscreenElement?.tagName ?? "none")).toBe("IFRAME");
    await visitor.keyboard.press("Escape"); await visitor.evaluate(() => document.fullscreenElement && document.exitFullscreen());

    // Staff enable the full player for this exact URL, with a recorded reason.
    staff = await browser.newContext(); const admin = await staff.newPage();
    const adminId = await signIn(staff, "Embed Test Admin");
    await db.insert(s.studioRoles).values({ userId: adminId, role: "xr_admin" });
    await admin.goto("/admin/demo-trust");
    await expect(admin.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Demo player access" })).toHaveAttribute("aria-current", "page");
    const row = admin.getByRole("article", { name: "Canon DNA (embed QA)" });
    await expect(row).toContainText("Standard player");
    await row.getByLabel("Reason for this change (recorded in the audit log)").fill("Reviewed the student's Vercel deployment: no sign-in, no third-party content.");
    admin.once("dialog", d => void d.accept());
    await row.getByRole("button", { name: "Enable full player for this URL" }).click();
    await expect(row.getByRole("status").filter({ hasText: "Full player enabled for this exact URL." })).toBeVisible();
    await admin.reload();
    await expect(admin.getByRole("article", { name: "Canon DNA (embed QA)" })).toContainText("Full player");
    await shot(admin.getByRole("article", { name: "Canon DNA (embed QA)" }), "05-admin-demo-player-access");

    await visitor.goto(`/projects/${projectId}?autoplay=0`);
    await visitor.getByRole("button", { name: "Play Demo / Launch Experience" }).click();
    const trusted = visitor.getByTitle("Canon DNA (embed QA) playable demo");
    expect((await trusted.getAttribute("sandbox"))?.split(" ").sort()).toEqual(["allow-downloads", "allow-forms", "allow-popups", "allow-popups-to-escape-sandbox", "allow-same-origin", "allow-scripts"]);
    await expect(visitor.frameLocator("iframe").getByText("CANON DNA").first()).toBeVisible({ timeout: 20_000 });
    // With its own origin the app can use storage, which the standard player blocks.
    const storage = await visitor.frames().find(f => f.url().startsWith(canon))!.evaluate(() => { try { localStorage.setItem("embed-qa", "1"); return localStorage.getItem("embed-qa"); } catch (e) { return (e as Error).name; } });
    expect(storage).toBe("1");
    await shot(visitor.locator("section[aria-labelledby=project-demo-title]"), "06-public-trusted-player");

    // Changing the demo URL returns the project to the standard player and records why.
    await visitor.goto(`/student/projects/${projectId}/edit`);
    await expect(visitor.getByText("Staff have turned on the full player for this link.")).toBeVisible();
    await visitor.getByLabel("Live demo URL (optional)").fill(sync);
    await visitor.getByRole("button", { name: "Save project" }).click();
    await expect(visitor.getByRole("status", { name: "Project feedback" })).toHaveText("Project saved.");
    await expect(visitor.getByText("Staff have turned on the full player for this link.")).toHaveCount(0);
    await visitor.goto(`/projects/${projectId}?autoplay=0`);
    await visitor.getByRole("button", { name: "Play Demo / Launch Experience" }).click();
    await expect(visitor.getByTitle("Canon DNA (embed QA) playable demo")).toHaveAttribute("sandbox", "allow-scripts");
    await admin.reload();
    const after = admin.getByRole("article", { name: "Canon DNA (embed QA)" });
    await expect(after).toContainText("Standard player");
    await after.getByText("Player access history").click();
    await expect(after).toContainText("Reset after URL change by Embed Test Student");
    await expect(after).toContainText("Full player enabled by Embed Test Admin");
    await shot(after, "09-admin-auto-reset-history");

    // Phones get external launch first.
    phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const mobile = await phone.newPage(); await mobile.goto(`/projects/${projectId}?autoplay=0`);
    // Server render assumes a large screen; the phone order applies once the page hydrates.
    const actions = mobile.locator("#project-demo-title ~ div").first().locator("a, button");
    await expect.poll(async () => (await actions.allInnerTexts()).slice(0, 2).join(" | ")).toMatch(/^Open Externally.* | Play Demo/);
    await expect(mobile.getByRole("status").filter({ hasText: "On a phone, Open Externally usually works best" })).toBeVisible();
    await mobile.getByRole("link", { name: /Open Externally/ }).scrollIntoViewIfNeeded(); await shot(mobile, "07-mobile-external-first");
    await mobile.goto("/help/projects"); await shot(mobile, "08-mobile-help-guide");
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await phone?.close(); await staff?.close();
    if (projectId) {
      await db.delete(s.projectDemoTrustEvents).where(eq(s.projectDemoTrustEvents.projectId, projectId));
      await db.delete(s.projectDemoSettings).where(eq(s.projectDemoSettings.projectId, projectId));
      const members = await db.select().from(s.projectMemberships).where(eq(s.projectMemberships.projectId, projectId));
      if (members.length) await db.delete(s.projectContributions).where(inArray(s.projectContributions.membershipId, members.map(m => m.id)));
      await db.delete(s.projectMemberships).where(eq(s.projectMemberships.projectId, projectId));
      await db.delete(s.projectRepositories).where(eq(s.projectRepositories.projectId, projectId));
      await db.delete(s.projectMedia).where(eq(s.projectMedia.projectId, projectId));
      await db.delete(s.projects).where(eq(s.projects.id, projectId));
    }
    if (users.length) {
      await db.delete(s.studioRoles).where(inArray(s.studioRoles.userId, users));
      await db.delete(s.studentProfiles).where(inArray(s.studentProfiles.ownerUserId, users));
      await db.delete(s.studentAffiliations).where(inArray(s.studentAffiliations.userId, users));
      await db.delete(s.authUsers).where(inArray(s.authUsers.id, users));
    }
    await connection.client.end();
  }
});
