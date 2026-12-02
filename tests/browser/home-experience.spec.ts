import { expect, test, type Page } from "@playwright/test";

import { INDUSTRY_INTAKE_URL } from "../../src/config/launch";
import { launch } from "../../src/config/launch";

const disableWebGL = (page: Page) => page.addInitScript(() => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    return type.startsWith("webgl") ? null : (original as (...args: unknown[]) => RenderingContext | null).call(this, type, ...rest);
  } as typeof HTMLCanvasElement.prototype.getContext;
});

test("homepage hero exposes one accessible headline, real published counts and every primary route", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveAccessibleName(/The people\.\s*The ideas\.\s*The possibilities\./);
  for (const [name, href] of [["Propose a collaboration", INDUSTRY_INTAKE_URL], ["Step into the ImmXrsive World", "/world"], ["Open student workspace", "/student/dashboard"]] as const) {
    await expect(main.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }
  const telemetry = main.locator("dl");
  await expect(telemetry.getByText("Published projects")).toBeVisible();
  await expect(telemetry.locator("dd").first()).toHaveText(/^\d{2,}$/);
  await expect(main.getByText("Featured projects are taking shape.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(test.info().project.name === "mobile-390" ? 390 : 1_280);
});

test("spatial stage keeps a complete poster when WebGL is unavailable", async ({ page }) => {
  await disableWebGL(page);
  await page.goto("/");
  const stage = page.locator("[data-status]");
  await expect(stage).toHaveAttribute("data-status", "unsupported");
  await expect(stage.locator("svg").first()).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Propose a collaboration", exact: true })).toBeVisible();
});

test("reduced motion renders a still scene, static content and native scrolling", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", baseURL: "http://127.0.0.1:3100", viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("[data-status]")).toHaveAttribute("data-still", "true");
  await page.getByRole("heading", { name: "From possibility to proof." }).scrollIntoViewIfNeeded();
  const unsettled = await page.evaluate(() => [...document.querySelectorAll("[data-motion-static]")].filter(element => {
    const style = getComputedStyle(element);
    return style.opacity !== "1" || style.clipPath !== "none" || style.transform !== "none";
  }).length);
  expect(unsettled).toBe(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains("lenis"))).toBe(false);
  await context.close();
});

test("smooth scrolling is limited to the homepage and the project index stays keyboard reachable", async ({ page }) => {
  test.skip(test.info().project.name === "mobile-390", "Lenis is disabled for coarse pointers.");
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("lenis"))).toBe(true);
  const directory = page.getByRole("link", { name: "See the showcase.", exact: true });
  await directory.focus();
  await expect(directory).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/showcase$/);
  expect(await page.evaluate(() => document.documentElement.classList.contains("lenis"))).toBe(false);
});


test("homepage stories use approved content and preserve project discovery", async ({ page }) => {
  test.skip(!launch.showStudentStories, "Student stories are switched off for launch (src/config/launch.ts).");
  const width = test.info().project.name === "mobile-390" ? 390 : 1440;
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const stories = page.getByRole("list", { name: "Student stories" });
  await expect(stories.getByRole("heading", { name: "Stories coming soon" })).toHaveCount(1);
  await expect(stories.getByRole("img")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /All updates/ })).toHaveAttribute("href", "/updates");
  await expect(page.locator('[data-skiper="47"]')).toHaveCount(0);
  await stories.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/brand-refresh/stories-${width}.png` });
  await page.evaluate(() => { window.scrollTo(0, 0); return document.fonts.ready; });
  await page.screenshot({ path: `test-results/brand-refresh/home-${width}.png`, fullPage: true });
  await page.screenshot({ path: `test-results/brand-refresh/hero-${width}.png` });
  await page.getByRole("main").getByRole("link", { name: "See the showcase", exact: true }).first().click();
  await expect(page).toHaveURL(/\/showcase$/);
  await expect(page.getByRole("main")).toBeVisible();
});
