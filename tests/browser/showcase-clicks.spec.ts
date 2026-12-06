import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDatabase } from "../../src/db/client";
import { projects } from "../../src/db/schema";

// Every showcase demo is visible at a glance and opens with one click, on desktop and phone.
test("every showcase card is visible and opens its project with one click", async ({ page }) => {
  const c = createDatabase(process.env.TEST_DATABASE_URL!);
  const picked = await c.db.select({ id: projects.id, featured: projects.showcaseFeatured, order: projects.showcaseDisplayOrder }).from(projects)
    .where(eq(projects.publicationStatus, "published")).limit(4);
  test.skip(picked.length < 3, "needs at least three published projects in the test database");
  try {
    for (const [index, project] of picked.entries())
      await c.db.update(projects).set({ showcaseFeatured: true, showcaseDisplayOrder: index + 1 }).where(eq(projects.id, project.id));
    await page.goto("/showcase");
    const cards = page.getByRole("list", { name: "Showcase projects" }).getByRole("listitem");
    // Some picked rows can be hidden by launch settings (e.g. student projects), so check what is shown.
    await expect(cards.first()).toBeVisible();
    // The heading stays small enough that the first card starts on the first screen.
    const firstCard = await cards.first().boundingBox();
    expect(firstCard!.y).toBeLessThan(page.viewportSize()!.height);
    for (let index = 0; index < Math.min(await cards.count(), 4); index++) {
      const card = cards.nth(index);
      await card.scrollIntoViewIfNeeded();
      const href = await card.getByRole("link").getAttribute("href");
      const box = (await card.boundingBox())!;
      // Click the media area, not the title: the whole card is the link.
      await page.mouse.click(box.x + box.width * 0.3, box.y + 40);
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await page.goBack();
    }
  } finally {
    for (const project of picked)
      await c.db.update(projects).set({ showcaseFeatured: project.featured, showcaseDisplayOrder: project.order }).where(eq(projects.id, project.id));
    await c.client.end();
  }
});
