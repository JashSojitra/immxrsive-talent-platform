import { launch } from "../../src/config/launch";
import { expect, test } from "@playwright/test";

// 3D boots in software rendering on CI runners (no GPU), which is far slower than a real device.
const SLOW_3D_MS = 60_000;

test("/world opens the 3D intro (or the list fallback when WebGL is unavailable)", async ({ page }) => {
  test.setTimeout(SLOW_3D_MS * 2);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/world");
  const enter = page.getByRole("button", { name: "Enter the world" });
  const listHeading = page.getByRole("heading", { level: 1, name: "ImmXrsive World" });
  await expect(enter.or(listHeading)).toBeVisible({ timeout: SLOW_3D_MS });
  // The world sits inside the main site's chrome.
  await expect(page.locator("body > header")).toBeVisible();
  await expect(page.locator("body > footer")).toBeAttached();
  await expect(page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "ImmXrsive World" })).toHaveAttribute("href", "/world");
  if (await enter.isVisible()) {
    const header = await page.locator("body > header").boundingBox();
    const canvas = await page.locator("canvas").boundingBox();
    expect(canvas!.y).toBeCloseTo(header!.height, 0);
    expect(canvas!.height + header!.height).toBeCloseTo(page.viewportSize()!.height, 0);
    await page.locator("body > footer").scrollIntoViewIfNeeded();
    await expect(page.locator("body > footer")).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole("link", { name: "Back to main site" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("button", { name: "View as a list" })).toHaveCount(0);
    await enter.click();
    const hop = page.getByRole("button", { name: "Hop", exact: true });
    if (test.info().project.name === "mobile-390") {
      await expect(hop).toBeVisible();
      const stick = page.locator('[class*="_stick"]');
      const dock = await page.getByRole("navigation", { name: "World controls" }).boundingBox();
      const stickBox = await stick.boundingBox();
      const hopBox = await hop.boundingBox();
      expect(stickBox!.y).toBeGreaterThan(dock!.y + dock!.height);
      expect(hopBox!.y).toBeGreaterThan(dock!.y + dock!.height);
      expect(stickBox!.y).toBeGreaterThan(header!.height);
      await page.mouse.move(stickBox!.x + stickBox!.width / 2, stickBox!.y + stickBox!.height / 2);
      await page.mouse.down();
      await page.mouse.move(stickBox!.x + stickBox!.width - 5, stickBox!.y + stickBox!.height / 2);
      await expect(stick.locator("span")).not.toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
      await page.mouse.up();
      await expect(stick.locator("span")).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
      await hop.click();
    }
    await page.getByRole("button", { name: "Places" }).click({ timeout: SLOW_3D_MS });
    await expect(page.getByRole("navigation", { name: "Places" }).getByRole("button")).toHaveCount(launch.showStudentStories ? 6 : 5);
    await expect(page.getByRole("navigation", { name: "World controls" }).getByRole("button", { name: "List" })).toHaveCount(0);
  }
  await page.screenshot({ path: `test-results/world-${test.info().project.name}.png` });
  expect(errors).toEqual([]);
});

test("/world?kiosk is full screen without the site chrome but keeps the project notice", async ({ page }) => {
  test.setTimeout(SLOW_3D_MS * 2);
  await page.goto("/world?kiosk");
  const enter = page.getByRole("button", { name: "Enter the world" });
  const listHeading = page.getByRole("heading", { level: 1, name: "ImmXrsive World" });
  await expect(enter.or(listHeading)).toBeVisible({ timeout: SLOW_3D_MS });
  if (await listHeading.isVisible()) {
    // Without WebGL the list view keeps the site chrome, which carries the notice.
    await expect(page.locator("body > header")).toBeVisible();
    await expect(page.locator("body > footer")).toBeAttached();
    return;
  }
  await expect(page.locator("body > header")).toBeHidden();
  await expect(page.locator("body > footer")).toBeHidden();
  // The site's own notice is hidden with the chrome; the world shows its own copy.
  await expect(page.locator("#site-content").getByText("NCoE ImmXrsive Talent & Industry Platform", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to main site" })).toHaveCount(0);
});

test("/world?list renders every place without WebGL", async ({ page }) => {
  await page.goto("/world?list");
  await expect(page.getByRole("heading", { level: 1, name: "ImmXrsive World" })).toBeVisible();
  if (launch.showStudentStories) await expect(page.getByRole("list", { name: "Student stories" })).toContainText("Story coming soon");
  else await expect(page.getByRole("list", { name: "Student stories" })).toHaveCount(0);
  const showcase = page.getByRole("list", { name: "Showcase projects" });
  if (await showcase.count()) await expect(showcase.getByRole("link").first()).toHaveAttribute("href", /^\/projects\//);
  else await expect(page.getByText("Featured work coming soon")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fresh off the press." })).toBeVisible();
  await expect(page.getByRole("region", { name: "Newsstand papers" })).toBeVisible();
  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(test.info().project.name === "mobile-390" ? 390 : 1_280);
});

test("the Stories House shelf renders the student volumes (3D, or the static shelf without WebGL)", async ({ page }) => {
  test.setTimeout(SLOW_3D_MS * 2);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/world/stories", route => route.fulfill({ json: [] }));
  await page.goto("/world/stories-shelf.html");
  const tabs = page.getByRole("tablist", { name: "Choose a volume" }).getByRole("tab");
  const fallback = page.locator("#static-fallback:not([hidden])");
  await expect(tabs.first().or(fallback)).toBeVisible({ timeout: SLOW_3D_MS });
  if (await fallback.count()) {
    // CI runners often have no WebGL: the shelf must still list every volume.
    await expect(fallback.locator(".fallback-book")).toHaveCount(7);
    await expect(fallback).toContainText("Coming Soon");
  } else {
    await expect(tabs).toHaveCount(7);
    await expect(page.locator("#selection-title")).toHaveText("Coming Soon");
  }
  await page.screenshot({ path: `test-results/shelf-${test.info().project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});


test("Newsstand shows at most five published papers in the accessible world", async ({ page, request }) => {
  await page.goto("/world?list");
  const papers = page.getByRole("region", { name: "Newsstand papers" });
  await expect(papers).toBeVisible();
  expect(await papers.getByRole("article").count()).toBeLessThanOrEqual(5);
  const volumes = await (await request.get("/api/world/stories")).json();
  expect(volumes.length).toBeGreaterThanOrEqual(7);
  for (const volume of volumes) expect(volume.href === null || volume.href.startsWith("/updates/")).toBe(true);
  await papers.screenshot({ path: `test-results/newsstand-list-${test.info().project.name}.png` });
});

test("arrival at the Newsstand opens its paper panel in 3D or the list fallback", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/world");
  const enter = page.getByRole("button", { name: "Enter the world" });
  const fallback = page.getByRole("heading", { level: 1, name: "ImmXrsive World" });
  await expect(enter.or(fallback)).toBeVisible({ timeout: SLOW_3D_MS });
  if (await enter.isVisible()) {
    await enter.click();
    await page.getByRole("button", { name: "Places", exact: true }).click();
    await page.getByRole("navigation", { name: "Places" }).getByRole("button", { name: /Newsstand/ }).click();
    await expect(page.getByRole("heading", { name: "Fresh off the press." })).toBeVisible({ timeout: SLOW_3D_MS });
  }
  await expect(page.getByRole("region", { name: "Newsstand papers" })).toHaveCSS("opacity", "1");
  await page.screenshot({ path: `test-results/newsstand-${test.info().project.name}.png` });
});

test("Stories House warms after the interactive intro and retains its ready frame", async ({ page }, info) => {
  test.skip(!launch.showStudentStories, "Student stories are switched off for launch (src/config/launch.ts).");
  test.setTimeout(SLOW_3D_MS * 2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "deviceMemory", { value: 4 });
    // Hold idle work until the test has seen the live intro and completed window load.
    window.requestIdleCallback = callback => {
      document.documentElement.dataset.testIdleScheduled = "true";
      document.addEventListener("run-test-idle", () => callback({ didTimeout: false, timeRemaining: () => 50 }), { once: true });
      return 1;
    };
    window.cancelIdleCallback = () => {};
  });
  let requests = 0;
  await page.route("**/api/world/stories", route => {
    requests++;
    return route.fulfill({ json: [{
      name: "Fixture student", role: "Student", photoUrl: null, excerpt: "Fixture excerpt", href: "/updates/fixture-story",
      highlights: [{ title: "Fixture story", date: "2025-01-02T12:00:00Z", excerpt: "Fixture excerpt", href: "/updates/fixture-story", category: "student_success" }],
    }] });
  });
  await page.goto("/world");
  const intro = page.getByRole("button", { name: "Enter the world" });
  const fallback = page.getByRole("heading", { level: 1, name: "ImmXrsive World" });
  await expect(intro.or(fallback)).toBeVisible({ timeout: SLOW_3D_MS });
  test.skip(await fallback.isVisible(), "A World WebGL context is required for the warm shelf and camera checks.");
  await expect(page.locator("html")).toHaveAttribute("data-test-idle-scheduled", "true");
  expect(requests).toBe(0);
  await page.evaluate(() => document.dispatchEvent(new Event("run-test-idle")));
  const iframe = page.locator('iframe[title="Stories House: student volumes"]');
  const shelf = page.frameLocator('iframe[title="Stories House: student volumes"]');
  await expect(shelf.locator("#static-fallback")).not.toHaveAttribute("hidden", "", { timeout: SLOW_3D_MS });
  await expect(shelf.locator(".fallback-book--published")).toHaveCount(1);
  await expect(iframe).toBeHidden();
  await expect(page.locator('[data-intro-brand="true"]')).toHaveAttribute("data-visible", "true");
  await expect(page.locator('[data-intro-brand="true"]')).toHaveText("Algoma University");
  await expect(page.locator('[data-intro-brand="true"]')).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "test-results/stories-default-" + info.project.name + ".png" });

  await intro.click();
  await page.getByRole("button", { name: "Tour", exact: true }).click();
  await expect(page.getByText("Our home in downtown Brampton.", { exact: true })).toBeVisible({ timeout: SLOW_3D_MS });
  await page.screenshot({ path: "test-results/algoma-tour-" + info.project.name + ".png" });
  await expect(page.getByText("The people behind the work.", { exact: true })).toBeVisible({ timeout: SLOW_3D_MS });
  await page.screenshot({ path: "test-results/stories-tour-" + info.project.name + ".png" });
  await page.getByRole("button", { name: "Stop tour" }).click();
  const enter = page.getByRole("button", { name: /Enter Stories House/ });
  await enter.click();
  await expect(shelf.getByText("Binding the collection")).toBeHidden();
  await expect(shelf.getByRole("button", { name: "Open book" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the world" }).click();
  await expect(enter).toBeFocused();
  await enter.click();
  await expect(shelf.getByRole("button", { name: "Open book" })).toBeVisible();
  expect(requests).toBe(1);
});
