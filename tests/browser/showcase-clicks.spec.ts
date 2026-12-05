import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDatabase } from "../../src/db/client";
import { projects } from "../../src/db/schema";

// Issue: only the centre card opened; side cards must open with one click on desktop and phone.
test("every visible showcase card opens its project with one click", async ({ page }) => {
  const c = createDatabase(process.env.TEST_DATABASE_URL!);
  const picked = await c.db.select({ id: projects.id, featured: projects.showcaseFeatured, order: projects.showcaseDisplayOrder }).from(projects)
    .where(eq(projects.publicationStatus, "published")).limit(4);
  test.skip(picked.length < 3, "needs at least three published projects in the test database");
  try {
    for (const [index, project] of picked.entries())
      await c.db.update(projects).set({ showcaseFeatured: true, showcaseDisplayOrder: index + 1 }).where(eq(projects.id, project.id));
    await page.goto("/showcase");
    const carousel = page.locator('[data-skiper="47"]');
    await expect(carousel).toBeVisible();
    const viewport = page.viewportSize()!;
    // Click the first card that is visible on screen but not the centred one.
    const side = carousel.locator(".swiper-slide:not(.swiper-slide-active) a").filter({ visible: true });
    let target: string | null = null;
    for (const link of await side.all()) {
      const box = await link.boundingBox();
      if (!box) continue;
      const left = Math.max(box.x, 0), right = Math.min(box.x + box.width, viewport.width);
      if (right - left < 60) continue;
      target = await link.getAttribute("href");
      // Aim at the card's image area, clear of the floating collaboration button in the corner.
      const x = (left + right) / 2, y = Math.max(box.y, 0) + 60;
      expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("a")?.getAttribute("href") ?? null, [x, y])).toBe(target);
      await page.mouse.click(x, y);
      break;
    }
    test.skip(!target, "no side card is on screen at this width");
    await expect(page).toHaveURL(new RegExp(`${target}$`));
  } finally {
    for (const project of picked)
      await c.db.update(projects).set({ showcaseFeatured: project.featured, showcaseDisplayOrder: project.order }).where(eq(projects.id, project.id));
    await c.client.end();
  }
});
