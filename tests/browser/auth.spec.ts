import { expect, test } from "@playwright/test";

test("student sign-in is accessible and keyboard-operable", async ({ page }, testInfo) => {
  await page.goto("/student/sign-in");

  await expect(page.getByRole("heading", { name: /your work.*your identity/i })).toBeVisible();
  await expect(page.getByText("Student access", { exact: true })).toBeVisible();
  await expect(page.getByText(/Release 2/i)).toHaveCount(0);
  const signIn = page.getByRole("link", { name: "Continue with GitHub" });
  await expect(signIn).toBeEnabled();
  // Walk the actual shared navigation order; the sign-in action must stay reachable.
  for (let step = 0; step < 30; step++) {
    await page.keyboard.press("Tab");
    if (await signIn.evaluate(link => link === document.activeElement)) break;
  }
  await expect(signIn).toBeFocused();
  await expect(page.locator("canvas")).toHaveCount(0);

  if (testInfo.project.name === "mobile-390") {
    const viewport = page.viewportSize();
    expect(viewport?.width).toBe(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test("student dashboard redirects unauthenticated visitors", async ({ page }) => {
  await page.goto("/student/dashboard");
  await expect(page).toHaveURL(/\/student\/sign-in\?callbackURL=%2Fstudent%2Fdashboard$/);
  await expect(page.getByRole("link", { name: "Continue with GitHub" })).toBeVisible();
});

test("student verification and its APIs fail closed when signed out", async ({ page }) => {
  await page.goto("/student/verify");
  await expect(page).toHaveURL(/\/student\/sign-in\?callbackURL=%2Fstudent%2Fverify$/);

  const response = await page.request.post("/api/v1/student/verification/request", {
    data: { email: "student@algomau.ca" },
  });
  expect(response.status()).toBe(401);
  const body = await response.text();
  expect(body).not.toContain("student@algomau.ca");
  expect(body).not.toContain("BETTER_AUTH_SECRET");
});

test("Release 1 public journeys remain unauthenticated", async ({ page }) => {
  for (const path of [
    "/talent",
    "/students/S01",
    "/projects/P01",
    "/inquiry/student/S01",
    "/inquiry/project/P01",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBeLessThan(400);
    await expect(page).not.toHaveURL(/\/student\/sign-in/);
  }
});

test("GitHub sign-in still starts when a privacy blocker blocks */sign-in/social* (Brave Shields)", async ({ page }, testInfo) => {
  // Better Auth allows ~3 sign-in starts per 10 s per IP; one project keeps this test under that limit.
  test.skip(testInfo.project.name !== "desktop", "Sign-in starts are rate limited per IP.");
  const blocked: string[] = [];
  await page.route(url => url.href.includes("sign-in/social"), route => { blocked.push(route.request().url()); return route.abort("blockedbyclient"); });
  // Capture the real server redirect without following it, so tests never contact GitHub.
  const starts: Array<{ status: number; location: string; cookies: string[] }> = [];
  await page.route(url => url.pathname === "/auth/github/start", async route => {
    const response = await route.fetch({ maxRedirects: 0 });
    starts.push({ status: response.status(), location: response.headers()["location"] ?? "", cookies: (await response.headersArray()).filter(h => h.name.toLowerCase() === "set-cookie").map(h => h.value) });
    await route.fulfill({ status: 200, contentType: "text/html", headers: Object.fromEntries((await response.headersArray()).filter(h => h.name.toLowerCase() === "set-cookie").map(h => ["set-cookie", h.value])), body: "<!doctype html><title>Redirect captured</title><h1>Redirect to GitHub captured</h1>" });
  });
  for (const [path, callback] of [["/student/sign-in?callbackURL=%2Fstudent%2Fprojects", "/student/projects"], ["/admin/sign-in?callbackURL=%2Fadmin%2Fprojects", "/admin/projects"]] as const) {
    await page.context().clearCookies(); const before = starts.length;
    await page.goto(path);
    const signIn = page.getByRole("link", { name: "Continue with GitHub" });
    expect(await signIn.getAttribute("href")).toMatch(new RegExp("^/auth/github/start[?]callbackURL=" + encodeURIComponent(callback) + "&"));
    await signIn.click();
    await expect(page.getByRole("heading", { name: "Redirect to GitHub captured" })).toBeVisible();
    expect(starts).toHaveLength(before + 1); const started = starts[starts.length - 1];
    expect(started.status).toBe(302);
    const authorize = new URL(started.location);
    expect(authorize.origin + authorize.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(authorize.searchParams.get("state")).toBeTruthy();
    expect(authorize.searchParams.get("scope")).toBe("user:email");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorize.searchParams.get("code_challenge")).toBeTruthy();
    expect(started.cookies.some(c => c.startsWith("immxrsive.state=") && /httponly/i.test(c))).toBe(true);
    expect((await page.context().cookies("http://127.0.0.1:3100")).some(c => c.name === "immxrsive.state")).toBe(true);
  }
  expect(blocked).toEqual([]);
});

test("the start route refuses external callbacks", async ({ request }) => {
  const response = await request.get("/auth/github/start?callbackURL=https%3A%2F%2Fevil.example%2F", { maxRedirects: 0 });
  expect(response.status()).toBe(400);
});
