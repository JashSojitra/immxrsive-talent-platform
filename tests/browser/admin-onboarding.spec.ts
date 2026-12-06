import { expectFocusRing, pressControl, tabTo } from "./keyboard";
import { randomUUID } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDatabase, type Database } from "../../src/db/client";
import * as s from "../../src/db/schema";
const origin = "http://127.0.0.1:3100";
async function signInAdmin(page: Page, db: Database) {
  const origin = test.info().project.use.baseURL ?? "http://127.0.0.1:3100";
  const auth = betterAuth({ baseURL: origin, secret: "browser-test-secret-with-at-least-thirty-two-characters", database: drizzleAdapter(db, { provider: "pg", schema: { user: s.authUsers, session: s.authSessions, account: s.authAccounts, verification: s.authVerifications } }), emailAndPassword: { enabled: true }, advanced: { cookiePrefix: "immxrsive" } });
  const response = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: "Synthetic Administrator", email: `admin-${randomUUID()}@example.test`, password: "test-only-admin-password-long-enough" }) }));
  expect(response.status).toBe(200); const { user } = await response.json() as { user: { id: string } };
  const cookie = response.headers.getSetCookie().find(v => v.split("=", 1)[0].includes("session_token"))!.split(";", 1)[0]; const separator = cookie.indexOf("=");
  await page.context().addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator+1), url: origin, httpOnly: true, sameSite: "Lax" }]);
  return { user, auth };
}
test("anonymous administrator access and forged requests are denied", async ({ page, request }) => {
  await page.goto("/admin"); await expect(page).toHaveURL(/\/admin\/sign-in/); await expect(page.getByRole("heading", { name: "Administrator sign in" })).toBeVisible();
  for (const path of ["/api/admin/projects", "/api/admin/access", "/api/admin/activity", "/api/admin/identity"]) {
    const response = await request.get(path); expect(response.status()).toBe(401); expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
test("dashboard groups staff navigation and links to existing sections", async ({ page }) => {
  const c = createDatabase(process.env.TEST_DATABASE_URL!);
  try {
    const { user } = await signInAdmin(page, c.db);
    await c.db.insert(s.studioRoles).values({ userId: user.id, role: "xr_admin" });
    await page.goto("/admin");
    const navigation = page.getByRole("navigation", { name: "Administration" });
    for (const name of ["Content", "Projects", "People", "Site & launch", "System"]) {
      await expect(navigation.getByRole("region", { name })).toBeVisible();
    }
    await expect(navigation.getByRole("link", { name: "Launch cleanup" })).toHaveCount(0);
    const summary = page.getByRole("navigation", { name: "Dashboard summary" });
    for (const label of ["Pending reviews", "Published projects", "Stories & updates", "Inquiries", "Featured items"]) {
      await expect(summary.getByRole("link", { name: label })).toContainText(/\d/);
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await summary.getByRole("link", { name: "Featured items" }).click();
    await expect(page.getByLabel("Sort projects")).toHaveValue("showcase");
    await page.goto("/admin");
    await summary.getByRole("link", { name: "Inquiries" }).click();
    await expect(page).toHaveURL(/\/admin\/partners#inquiries$/);
    await expect(page.getByRole("heading", { name: "Inquiries", exact: true })).toBeVisible();
    await c.db.update(s.studioRoles).set({ role: "platform_super_admin" }).where(eq(s.studioRoles.userId, user.id));
    await page.goto("/admin");
    await expect(navigation.getByRole("link", { name: "Launch cleanup" })).toBeVisible();
  } finally {
    await c.client.end();
  }
});
test("staff import, configure, credit, preview and publish without student account", async ({ page }, info) => {
  test.setTimeout(90000);
  const c = createDatabase(process.env.TEST_DATABASE_URL!); const db = c.db;
  try {
    const { user, auth } = await signInAdmin(page, db);
    await page.goto("/admin"); await expect(page.getByRole("heading", { name: "Administrator access required" })).toBeVisible();
    // Synthetic role setup exists only in the guarded disposable browser test database.
    await db.insert(s.studioRoles).values({ userId: user.id, role: "platform_super_admin" });
    await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto("/admin/projects/new");
    await expect(page.getByRole("heading", { level: 1, name: "Create a project", exact: true })).toBeVisible();
    await expect(page.locator("[data-editor-ready]")).toHaveAttribute("data-editor-ready", "true");
    // goto can finish before the streamed editor hydrates. Once ready, start at
    // the document, without selecting any link or changing the real tab order.
    await page.locator("body").evaluate(body => {
      const previous = body.getAttribute("tabindex");
      body.setAttribute("tabindex", "-1");
      body.focus();
      if (previous === null) body.removeAttribute("tabindex");
      else body.setAttribute("tabindex", previous);
    });
    const skipAdmin = page.getByRole("link", { name: "Skip to administration" });
    for (let step = 0; step < 30; step++) {
      await page.keyboard.press("Tab");
      if (await skipAdmin.evaluate(link => link === document.activeElement)) break;
    }
    await expect(skipAdmin).toBeFocused();
    await page.keyboard.press("Enter"); await expect(page.getByRole("main")).toBeFocused();
    // The jump bar comes first in the page, then the first group (repository intake).
    await page.keyboard.press("Tab"); await expect(page.getByRole("navigation", { name: "Jump to section" }).getByRole("link").first()).toBeFocused();
    await page.keyboard.press("Enter"); await expect(page.getByLabel("Public GitHub repository URL")).toBeFocused();
    await page.getByLabel("Public GitHub repository URL").fill("https://github.com/qa/xr-studio");
    await page.getByRole("button", { name: "Fetch repository suggestions" }).click();
    await page.getByRole("button", { name: "Apply suggestions to empty fields" }).click();
    await expect(page.getByLabel("Summary", { exact: true })).toHaveValue("Public repository metadata for deterministic QA.");
    await expect(page.getByLabel("Full description", { exact: true })).toHaveValue("Public repository metadata for deterministic QA.");
    await expect(page.getByRole("list", { name: "Selected technologies" })).toContainText("TypeScript");
    await expect(page.getByRole("list", { name: "Selected technologies" })).toContainText("CSS");
    await page.getByLabel("Original GitHub repository").fill(`https://github.com/synthetic/admin-${randomUUID()}`);
    const title = `Administrator experience ${randomUUID().slice(0,8)}`;
    // Jump bar: one tap to any editor group, and to Publish, while it stays on screen.
    const jumpBar = page.getByRole("navigation", { name: "Jump to section" });
    await jumpBar.getByRole("link", { name: "Publication and lifecycle", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Publication and lifecycle" })).toBeInViewport();
    await expect(jumpBar).toBeInViewport();
    await jumpBar.getByRole("link", { name: "Project narrative", exact: true }).click();
    await expect(page.getByLabel("Title", { exact: true })).toBeInViewport();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Fallback narrative (required to publish)").fill("Synthetic fallback description of the experience.");
    await page.getByLabel("Experience mode").selectOption("embed"); await page.getByLabel("Live experience URL (HTTPS)").fill("https://demo.example.com/experience");
    await page.getByRole("button", { name: "Add contributor credit" }).click();
    await page.getByLabel("Name — credit 1").fill("Descriptive creator"); await page.getByLabel("Project role — credit 1").fill("Developer");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/projects\/[^/]+\/edit$/); const id = page.url().split("/").at(-2)!;
    expect((await page.request.get(`/api/v1/projects/${id}`)).status()).toBe(404);
    await pressControl(page, page.getByRole("link", { name: "Technical reviews", exact: true }));
    const reviewRow = page.getByRole("article", { name: title, exact: true });
    await pressControl(page, reviewRow.getByRole("link", { name: "Preview", exact: true }));
    await expect(page.getByText("Private preview — saved project")).toBeVisible(); await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.goto(`${page.url()}?autoplay=0`); await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(await page.locator("iframe").count()).toBe(0);
    await page.route("https://demo.example.com/**", route => route.fulfill({ status: 200, contentType: "text/html", body: "<p>Synthetic experience loaded</p><button type=button>Fixture control</button>" }));
    const launch = page.getByRole("button", { name: "Launch embedded experience" });
    await tabTo(page, launch);
    await expectFocusRing(launch);
    await page.keyboard.press("Enter");
    await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts");
    await expect(page.frameLocator("iframe").getByText("Synthetic experience loaded")).toBeVisible();
    await tabTo(page, page.frameLocator("iframe").getByRole("button", { name: "Fixture control" }));
    await page.keyboard.press("Tab");
    await expectFocusRing(page.getByRole("button", { name: "Close experience" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Launch embedded experience" })).toBeFocused();
    await page.unroute("https://demo.example.com/**");
    await page.route("https://demo.example.com/**", route => route.fulfill({ status: 200, headers: { "X-Frame-Options": "DENY" }, contentType: "text/html", body: "<p>Blocked synthetic frame</p>" }));
    await page.getByRole("button", { name: "Launch embedded experience" }).click();
    await expect(page.getByText("Synthetic fallback description of the experience.")).toBeVisible();
    await page.getByRole("button", { name: "Close experience" }).click();
    await page.unroute("https://demo.example.com/**");
    await page.route("https://demo.example.com/**", route => route.abort("failed"));
    await page.getByRole("button", { name: "Launch embedded experience" }).click();
    await expect(page.getByText("Synthetic fallback description of the experience.")).toBeVisible();
    await page.getByRole("link", { name: "Return to editor", exact: true }).click();
    await page.getByRole("button", { name: "Publish directly", exact: true }).click(); await expect(page.getByRole("status").first()).toContainText("published");
    const state = page.getByLabel("Build state");
    await tabTo(page, state);
    await page.keyboard.press("r");
    await expect(state).toHaveValue("replaced");
    await pressControl(page, page.getByRole("button", { name: "Save demo availability" }));
    await expect(page.getByText("Demo availability saved.", { exact: true })).toBeVisible();
    await page.goto(`/projects/${id}?autoplay=0`);
    await expect(page.getByText("This build has been replaced.", { exact: false })).toBeVisible();
    await expect(launch).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Launch externally/ })).toHaveCount(0);
    await expect(page.getByText("Synthetic fallback description of the experience.")).toBeVisible();
    await page.goto(`/admin/projects/${id}/edit`);
    await page.getByLabel("Build state").selectOption("available");
    await page.getByRole("button", { name: "Save demo availability" }).click();
    await expect(page.getByText("Demo availability saved.", { exact: true })).toBeVisible();
    const publicResponse = await page.request.get(`/api/v1/projects/${id}`); expect(publicResponse.status()).toBe(200); const data = await publicResponse.json();
    expect(data.contributors[0]).toMatchObject({ name: "Descriptive creator", profileUrl: "" }); expect(JSON.stringify(data)).not.toContain(user.id);
    expect(await db.select().from(s.studentProfiles).where(eq(s.studentProfiles.ownerUserId, user.id))).toHaveLength(0);
    expect(await db.select().from(s.projectMemberships).where(eq(s.projectMemberships.projectId, id))).toHaveLength(0);
    const staleRequestId = randomUUID();
    await db.insert(s.operationalDiagnostics).values({
      requestId: staleRequestId, createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
      route: "/api/admin/imports/github", integration: "github", errorClass: "Error", message: "Stale diagnostics fixture",
    });
    const failedImport = await page.request.post("/api/admin/imports/github", {
      headers: { Origin: origin }, data: { repositoryUrl: "https://github.com/qa/limited" },
    });
    expect(failedImport.status()).toBe(429);
    const requestId = failedImport.headers()["x-request-id"];
    expect(requestId).toMatch(/^[a-f0-9-]{36}$/);
    await page.goto("/admin/diagnostics");
    await expect(page.getByRole("heading", { name: "Diagnostics" })).toBeVisible();
    const diagnostic = page.getByRole("listitem").filter({ hasText: requestId });
    await expect(diagnostic).toContainText("GitHub rate-limited the metadata request.");
    await expect(diagnostic).toContainText("/api/admin/imports/github");
    await expect(diagnostic).not.toContainText("github.com/qa/limited");
    expect(await db.select().from(s.operationalDiagnostics).where(eq(s.operationalDiagnostics.requestId, staleRequestId))).toHaveLength(0);
    await db.delete(s.operationalDiagnostics).where(eq(s.operationalDiagnostics.requestId, requestId));
    await page.goto("/admin/projects");
    const adminProject = page.getByRole("article", { name: title, exact: true });
    const studentProject = page.getByRole("article", { name: "Campus Service Request Platform", exact: true });
    async function curate(row: typeof adminProject, featured: boolean, order: string) {
      await row.getByRole("checkbox", { name: "Featured", exact: true }).setChecked(featured);
      await row.getByLabel("Display order").fill(order);
      await row.getByRole("button", { name: "Save showcase settings" }).click();
      await expect(row.getByRole("status", { name: "Showcase feedback" })).toHaveText("Showcase settings saved.");
    }
    await curate(adminProject, true, "20");
    try {
      await curate(studentProject, true, "10");
      await page.goto("/showcase");
      await expect(page.getByRole("list", { name: "Showcase projects" }).locator(":scope > li h2 a")).toHaveCount(2);
      await expect(page.getByRole("list", { name: "Showcase projects" }).locator(":scope > li h2 a").nth(0)).toHaveAttribute("href", "/projects/P02");
      await expect(page.getByRole("list", { name: "Showcase projects" }).locator(":scope > li h2 a").nth(1)).toHaveAttribute("href", `/projects/${id}`);
      await page.goto("/");
      const curatedLinks = page.getByRole("region", { name: "From possibility to proof." }).locator("ol > li > a");
      await expect(curatedLinks).toHaveCount(2);
      await expect(curatedLinks.nth(0)).toHaveAttribute("href", "/projects/P02");
      await expect(curatedLinks.nth(1)).toHaveAttribute("href", `/projects/${id}`);
      await page.goto("/admin/projects");
      await curate(studentProject, true, "30");
      await page.goto("/showcase");
      await expect(page.getByRole("list", { name: "Showcase projects" }).locator(":scope > li h2 a").first()).toHaveAttribute("href", `/projects/${id}`);
    } finally {
      await db.update(s.projects).set({ showcaseFeatured: false, showcaseDisplayOrder: 0 }).where(eq(s.projects.id, "P02"));
    }
    const targetResponse = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: "Synthetic Curator", email: `curator-${randomUUID()}@example.test`, password: "test-only-curator-password-long-enough" }) }));
    expect(targetResponse.status).toBe(200); const target = await targetResponse.json() as { user: { id: string } };
    await page.goto("/admin/settings/access"); await page.getByLabel("Target internal account ID").fill(target.user.id);
    await page.getByLabel("New role").selectOption("xr_curator"); await page.getByLabel("Reason / approved change reference").fill("Synthetic approved curator grant");
    await page.getByRole("button", { name: "Save access change" }).click(); await expect(page.getByText("Current role: xr_curator", { exact: true })).toBeVisible();
    expect((await db.select().from(s.studioRoles).where(eq(s.studioRoles.userId, target.user.id)))[0].role).toBe("xr_curator");
    await page.getByLabel("New role").selectOption(""); await page.getByLabel("Reason / approved change reference").fill("Synthetic approved curator revocation");
    await page.getByRole("button", { name: "Save access change" }).click(); await expect(page.getByText("Current role: No staff role", { exact: true })).toBeVisible();
    await page.goto(`/admin/projects/${id}/edit`); await page.getByRole("button", { name: "Archive saved project" }).click(); await expect(page.getByRole("status").first()).toContainText("archived");
    expect((await page.request.get(`/api/v1/projects/${id}`)).status()).toBe(404);
    await page.getByRole("button", { name: "Restore as private draft" }).click(); await expect(page.getByRole("status").first()).toContainText("draft");
    expect((await page.request.get(`/api/v1/projects/${id}`)).status()).toBe(404);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (info.project.name === "desktop") for (const width of [1201, 1280, 1361, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.screenshot({ path: info.outputPath("admin-project-restored.png"), fullPage: true });
    // Revoke while an editor is open, then verify the server rejects its next operation.
    await db.delete(s.studioRoles).where(eq(s.studioRoles.userId, user.id));
    const denied = await page.request.post(`/api/admin/projects/${id}`, { headers: { Origin: origin }, data: { action: "publish", version: 4 } }); expect(denied.status()).toBe(403);
  } finally { await c.client.end(); }
});
test("staff link a verified student profile as a read-only credit", async ({ browser }) => {
  test.setTimeout(90000);
  const c = createDatabase(process.env.TEST_DATABASE_URL!); const db = c.db;
  const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
  try {
    const auth = betterAuth({ baseURL: origin, secret: "browser-test-secret-with-at-least-thirty-two-characters", database: drizzleAdapter(db, { provider: "pg", schema: { user: s.authUsers, session: s.authSessions, account: s.authAccounts, verification: s.authVerifications } }), emailAndPassword: { enabled: true }, advanced: { cookiePrefix: "immxrsive" } });
    const signedIn = async (name: string) => {
      const response = await auth.handler(new Request(`${origin}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name, email: `credit-${randomUUID()}@example.test`, password: "test-only-credit-password-long-enough" }) }));
      expect(response.status).toBe(200); const { user } = await response.json() as { user: { id: string } };
      const cookie = response.headers.getSetCookie().find(v => v.split("=", 1)[0].includes("session_token"))!.split(";", 1)[0]; const separator = cookie.indexOf("=");
      const context = await browser.newContext({ reducedMotion: "reduce" }); contexts.push(context);
      await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: origin, httpOnly: true, sameSite: "Lax" }]);
      return { id: user.id, page: await context.newPage() };
    };
    const staff = await signedIn("Synthetic Credit Administrator");
    await db.insert(s.studioRoles).values({ userId: staff.id, role: "xr_admin" });
    const studentName = `Credited Student ${randomUUID().slice(0, 8)}`;
    const student = await signedIn(studentName);
    // Synthetic verified, published profile exists only in the disposable browser test database.
    await db.insert(s.studentAffiliations).values({ userId: student.id, institutionalEmail: `${student.id}@algomau.ca`, status: "verified", verifiedAt: new Date() });
    const [profile] = await db.insert(s.studentProfiles).values({ ownerUserId: student.id, publicationStatus: "published", studentStatus: "current", headline: "Synthetic credited student", biography: "Synthetic biography" }).returning();

    const page = staff.page; const title = `Credited showcase ${randomUUID().slice(0, 8)}`;
    await page.goto(`${origin}/admin/projects/new`);
    await expect(page.locator("[data-editor-ready]")).toHaveAttribute("data-editor-ready", "true");
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Summary", { exact: true }).fill("Synthetic curated summary.");
    await page.getByLabel("Full description", { exact: true }).fill("Synthetic curated description.");
    await page.getByLabel("Fallback narrative (required to publish)").fill("Synthetic fallback narrative.");
    await page.getByLabel("Find a student profile by name").fill(studentName);
    await page.getByRole("button", { name: "Search profiles" }).click();
    await page.getByRole("button", { name: `Add linked credit for ${studentName}` }).click();
    await expect(page.getByLabel("Profile internal ID (optional) — credit 1")).toHaveValue(profile.id);
    await expect(page.getByLabel("Project role — credit 1")).toHaveValue("");
    await page.getByLabel("Project role — credit 1").fill("Interaction designer");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/projects\/[^/]+\/edit$/); const id = page.url().split("/").at(-2)!;
    await page.getByRole("button", { name: "Publish directly", exact: true }).click(); await expect(page.getByRole("status").first()).toContainText("published");

    // Public: the project links to the profile and the profile links back, labelled as attribution.
    const project = await (await page.request.get(`${origin}/api/v1/projects/${id}`)).json();
    expect(project.contributors[0]).toMatchObject({ name: studentName, role: "Interaction designer", profileUrl: `/students/${profile.id}` });
    const anonymous = await browser.newContext({ reducedMotion: "reduce" }); contexts.push(anonymous);
    const visitor = await anonymous.newPage(); await visitor.goto(`${origin}/students/${profile.id}`);
    const publicCredits = visitor.getByRole("region", { name: "Credited in curated projects" });
    await expect(publicCredits).toContainText("descriptive attribution, not verified contribution records");
    await expect(publicCredits).toContainText("Interaction designer");
    await expect(publicCredits.getByRole("link", { name: `View curated project ${title}` })).toHaveAttribute("href", `/projects/${id}`);

    // Student: read-only dashboard credit; no membership, admin access or editor access.
    const studentPage = student.page; await studentPage.goto(`${origin}/student/dashboard`);
    const panel = studentPage.getByRole("region", { name: "Projects you're credited on" });
    await expect(panel.getByRole("link", { name: new RegExp(title) })).toHaveAttribute("href", `/projects/${id}`);
    await expect(panel).toContainText("do not add you to the project team or give you editing access");
    expect(await studentPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await studentPage.request.get(`${origin}/api/admin/projects/${id}`)).status()).toBe(403);
    expect((await studentPage.request.get(`${origin}/api/admin/profiles?q=Credited`)).status()).toBe(403);
    expect((await studentPage.request.post(`${origin}/api/admin/projects/${id}`, { headers: { Origin: origin }, data: { action: "unpublish", version: 2 } })).status()).toBe(403);
    await studentPage.goto(`${origin}/student/projects/${id}/edit`);
    await expect(studentPage.getByRole("heading", { name: "Project unavailable." })).toBeVisible();
    expect(await db.select().from(s.projectMemberships).where(eq(s.projectMemberships.projectId, id))).toHaveLength(0);
    expect((await db.select().from(s.projects).where(eq(s.projects.id, id)))[0]).toMatchObject({ managementMode: "ADMIN_MANAGED", maintainerUserId: null });

    // Unpublishing removes public links while retaining the student's private dashboard credit.
    await db.update(s.studentProfiles).set({ publicationStatus: "unpublished" }).where(eq(s.studentProfiles.id, profile.id));
    expect((await visitor.request.get(`${origin}/api/v1/students/${profile.id}`)).status()).toBe(404);
    await visitor.goto(`${origin}/students/${profile.id}`);
    await expect(visitor.getByText("not available.")).toBeVisible();
    await expect(visitor.getByRole("region", { name: "Credited in curated projects" })).toHaveCount(0);
    await studentPage.goto(`${origin}/student/dashboard`);
    await expect(studentPage.getByRole("heading", { name: "My profile" })).toBeVisible();
    await expect(studentPage.getByRole("region", { name: "Projects you're credited on" })).toContainText(title);
  } finally { for (const context of contexts) await context.close(); await c.client.end(); }
});

test("launch cleanup is super-admin only and requires a reviewed confirmation", async ({ page }) => {
  const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!);
  const id = randomUUID();
  const title = `Sample cleanup ${id}`;
  try {
    expect((await page.goto("/admin/launch-cleanup"))?.status()).toBe(403);
    const { user } = await signInAdmin(page, db);
    await db.insert(s.studioRoles).values({ userId: user.id, role: "xr_admin" });
    await page.goto("/admin");
    await expect(page.getByRole("link", { name: "Launch cleanup" })).toHaveCount(0);
    expect((await page.goto("/admin/launch-cleanup"))?.status()).toBe(403);

    await db.update(s.studioRoles).set({ role: "platform_super_admin" }).where(eq(s.studioRoles.userId, user.id));
    await db.insert(s.projects).values({ id, title, description: "Fixture evidence", domain: "XR", publicationStatus: "published" });
    await page.goto("/admin/launch-cleanup");
    await expect(page.getByRole("heading", { name: "Launch cleanup" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    const selection = page.getByRole("checkbox", { name: `Select ${title}` });
    await expect(selection).toBeChecked();
    await page.getByRole("button", { name: "Clear selection" }).click();
    await tabTo(page, selection);
    await expectFocusRing(selection);
    await page.keyboard.press("Space");
    await expect(selection).toBeChecked();
    await pressControl(page, page.getByRole("button", { name: "Preview", exact: true }));
    await expect(page.getByRole("heading", { name: "Cleanup preview" })).toBeFocused();
    const remove = page.getByRole("button", { name: "Remove from site" });
    await expect(remove).toBeDisabled();
    await page.getByLabel("Type REMOVE to confirm").fill("REMOVE");
    await pressControl(page, remove);
    await expect(page.getByRole("heading", { name: "Cleanup complete" })).toBeFocused();
    await expect(page.getByRole("link", { name: "View homepage" })).toHaveAttribute("href", "/");
    expect((await page.request.get(`/api/v1/projects/${id}`)).status()).toBe(404);
    await pressControl(page, page.getByRole("button", { name: "Undo last cleanup" }));
    await expect(page.getByRole("heading", { name: "Last cleanup restored" })).toBeFocused();
    expect((await page.request.get(`/api/v1/projects/${id}`)).status()).toBe(200);
  } finally {
    await db.update(s.projects).set({ publicationStatus: "unpublished" }).where(eq(s.projects.id, id));
    await client.end();
  }
});
