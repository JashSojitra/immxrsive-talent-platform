import { launch } from "../../src/config/launch";
import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { createDatabase } from "../../src/db/client";
import { authUsers, mediaAssets, projectAssets, projectScreenshots, projects, studentProfiles, students } from "../../src/db/schema";
import { DEMO_FIXTURE } from "../../src/projects/evidence-url";
import scale from "../../data/fixtures/final/scale_fixture.json" with { type: "json" };

test("talent and project listings request bounded thumbnails and defer full media", async ({ page }) => {
  if (!launch.showProjectsDirectory) {
    expect((await page.goto("/projects"))?.status()).toBe(404);
    return;
  }
  const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!);
  const owner = randomUUID();
  const projectId = randomUUID();
  const pagingStudents = scale.students.slice(0, 24).map(row => ({
    id: `${owner}-${row.id}`, name: row.name, status: "current" as const,
    profileStatus: "published" as const, headline: "", program: "",
  }));
  try {
    await db.transaction(async tx => {
      const bytes = await sharp({ create: { width: 1280, height: 800, channels: 3, background: "#582c83" } }).png().toBuffer();
      const image = { ownerUserId: owner, bytes, byteSize: bytes.length, mime: "image/png", width: 1280, height: 800,
        sha256: createHash("sha256").update(bytes).digest("hex") };
      await tx.insert(authUsers).values({ id: owner, name: "AAA Directory media fixture", email: `${owner}@example.test` });
      const [avatar] = await tx.insert(mediaAssets).values({ ...image, kind: "avatar" }).returning({ id: mediaAssets.id });
      const [screenshot] = await tx.insert(mediaAssets).values({ ...image, kind: "project_screenshot" }).returning({ id: mediaAssets.id });
      await tx.insert(students).values(pagingStudents);
      await tx.insert(studentProfiles).values({
        ownerUserId: owner, publicationStatus: "published", studentStatus: "current", avatarMediaId: avatar.id,
      });
      await tx.insert(projects).values({ id: projectId, title: "AAA Directory media fixture", description: "Browser-only project", domain: "XR", publicationStatus: "published" });
      await tx.insert(projectScreenshots).values({
        projectId, mediaId: screenshot.id, altText: "Directory fixture screenshot", displayOrder: 0, createdBy: owner,
      });
      await tx.insert(projectAssets).values([
        { id: randomUUID(), projectId, assetType: "playable", label: "Runtime", url: DEMO_FIXTURE, displayOrder: 0 },
        { id: randomUUID(), projectId, assetType: "video", label: "Video", url: "https://directory-media.example.org/demo.mp4", displayOrder: 1 },
      ]);
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("https://directory-media.example.org/**", route => route.abort());
    const unexpected: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      const thumbnail = url.pathname.startsWith("/media/") && url.searchParams.get("variant") === "directory";
      // Site chrome (the header logo) is a static same-origin brand asset, not listing media.
      const brandAsset = url.origin === "http://127.0.0.1:3100" && url.pathname.startsWith("/branding/");
      if (request.resourceType() === "media"
        || (request.resourceType() === "document" && !["/talent", "/projects"].includes(url.pathname))
        || url.hostname === "directory-media.example.org"
        || url.pathname === DEMO_FIXTURE
        || /\.(?:mp4|webm|wasm|pdf)(?:$|\/)/i.test(url.pathname)
        || (request.resourceType() === "image" && /^https?:/.test(url.protocol) && !thumbnail && !brandAsset && !url.pathname.endsWith("/favicon.ico"))
        || (url.pathname.startsWith("/media/") && !thumbnail)) unexpected.push(url.href);
    });

    for (const [path, selector, maxSize] of [
      ["/talent", 'a[aria-label="View AAA Directory media fixture\'s profile"] img', 128],
      ["/projects", 'article img[alt="Directory fixture screenshot"]', 640],
    ] as const) {
      await page.goto(path);
      const thumbnail = page.locator(selector);
      await expect(thumbnail).toHaveCount(1);
      await thumbnail.scrollIntoViewIfNeeded();
      await expect.poll(() => thumbnail.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(maxSize);
      await expect(page.locator("video, iframe")).toHaveCount(0);
      if (path === "/talent") {
        const pager = page.getByRole("navigation", { name: "Talent pages" });
        const next = pager.getByRole("button", { name: "Next" });
        await next.focus();
        await page.keyboard.press("Enter");
        await expect(pager).toContainText("Page 2 of");
        await expect(page).toHaveURL(/page=2/);
        expect(await pager.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      }
      expect(unexpected).toEqual([]);
    }
  } finally {
    try {
      await db.delete(students).where(inArray(students.id, pagingStudents.map(row => row.id)));
      await db.delete(projects).where(eq(projects.id, projectId));
      await db.delete(studentProfiles).where(eq(studentProfiles.ownerUserId, owner));
      await db.delete(mediaAssets).where(eq(mediaAssets.ownerUserId, owner));
      await db.delete(authUsers).where(eq(authUsers.id, owner));
    } finally {
      await client.end();
    }
  }
});
