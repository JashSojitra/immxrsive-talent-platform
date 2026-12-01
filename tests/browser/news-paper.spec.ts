import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDatabase } from "../../src/db/client";
import { articles, authUsers } from "../../src/db/schema";

test("Newsstand opens a sandboxed article, traps focus and opens the published story", async ({ page }) => {
  const { client, db } = createDatabase(process.env.TEST_DATABASE_URL!);
  const id = randomUUID();
  const slug = `newsstand-${id}`;
  const headline = "A new XR event in Brampton";
  try {
    await db.insert(authUsers).values({ id, name: "Newsstand fixture editor", email: `${id}@example.test` });
    await db.insert(articles).values({
      slug, title: headline, category: "event", status: "published", publishedAt: new Date(),
      excerpt: "The Newsstand browser test edition.", bodyMarkdown: "The complete browser test story.",
      authorDisplayName: "Fixture editor", createdBy: id, updatedBy: id,
    });

    await page.goto("/world?list");
    const opener = page.getByRole("region", { name: "Newsstand papers" }).getByRole("link", { name: headline });
    await opener.focus();
    await expect(opener).toHaveCSS("text-decoration-line", "underline");
    await opener.press("Enter");

    const dialog = page.getByRole("dialog", { name: headline });
    const frame = dialog.locator("iframe");
    const reader = frame.contentFrame();
    const back = reader.getByRole("button", { name: "Back to the world" });
    const fullStory = reader.getByRole("button", { name: "Read the full story" });
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    await expect(reader.getByRole("article")).toContainText("THE XR TIMES");
    await expect(reader.getByRole("heading", { name: headline })).toBeVisible();
    await expect(back).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(fullStory).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(back).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();

    await opener.click();
    await fullStory.click();
    await expect(page).toHaveURL(new RegExp(`/updates/${slug}$`));
    await expect(page.getByRole("heading", { name: headline })).toBeVisible();
  } finally {
    await db.update(articles).set({ status: "archived" }).where(eq(articles.createdBy, id));
    await client.end();
  }
});
