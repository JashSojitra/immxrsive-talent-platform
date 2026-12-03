import { expect, test } from "@playwright/test";
import { INDUSTRY_INTAKE_URL, launch } from "../../src/config/launch";

test("launch routes, public navigation and collaboration link follow the launch config", async ({ page, request }) => {
  const hidden = [
    ...(!launch.showTalent ? ["/talent", "/inquiry/student/S01"] : []),
    ...(!launch.showProjectsDirectory ? ["/projects"] : []),
    ...(!launch.showPartners ? ["/partners", "/partners/unavailable", "/inquiry/partner/unavailable"] : []),
  ];
  for (const path of hidden) expect((await request.get(path)).status(), path).toBe(404);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of hidden) expect(sitemap).not.toContain(`${path}</loc>`);
  expect(sitemap).toContain("/projects/P01</loc>");

  for (const path of ["/", "/showcase", "/projects/P01", "/world"]) {
    expect((await page.goto(path))?.status(), path).toBe(200);
    const floating = page.locator("[data-floating-collaboration]").getByRole("link", { name: "Propose a collaboration", includeHidden: true });
    if (path === "/") {
      // The hero has its own button, so the floating one waits until the visitor scrolls past it.
      await expect(page.locator("[data-floating-collaboration]")).toHaveAttribute("data-hidden", "");
      await page.locator("[data-hero-collaboration]").evaluate(element => window.scrollTo(0, element.getBoundingClientRect().bottom + window.scrollY + 200));
      await expect(page.locator("[data-floating-collaboration]")).not.toHaveAttribute("data-hidden", "");
    }
    await expect(floating).toBeVisible();
    await expect(floating).toHaveAttribute("href", INDUSTRY_INTAKE_URL);
    await expect(floating).toHaveAttribute("target", "_blank");
    await expect(floating).toHaveAttribute("rel", "noopener noreferrer");
    const menu = page.getByRole("button", { name: "Open navigation menu" });
    if (await menu.isVisible()) {
      await menu.click();
      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      await expect(mobileNav.getByRole("link", { name: "Showcase", exact: true })).toBeVisible();
      for (const href of hidden) await expect(mobileNav.locator(`a[href="${href}"]`)).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    for (const href of hidden) await expect(page.locator(`a[href="${href}"]`)).toHaveCount(0);
  }

  await expect(page.getByRole("button", { name: "Fly to Industry Dock", includeHidden: true })).toHaveCount(0);
  if (!launch.showStudentStories) await expect(page.getByRole("button", { name: "Fly to Stories House", includeHidden: true })).toHaveCount(0);
});
