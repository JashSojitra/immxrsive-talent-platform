import { expect, test } from "@playwright/test";

test("site and World reader fonts are served locally", async ({ page }) => {
  const externalFontRequests: string[] = [];
  page.on("request", request => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) externalFontRequests.push(request.url());
  });
  await page.goto("/updates");
  const fonts = await page.locator("html").evaluate(root => {
    const style = getComputedStyle(root);
    return Object.fromEntries(["--font-display", "--font-sans", "--font-accent", "--font-mono"]
      .map(name => [name, style.getPropertyValue(name).trim()]));
  });
  expect(fonts["--font-display"]).toBe(fonts["--font-sans"]);
  expect(fonts["--font-display"]).toMatch(/Mona.?Sans/i);
  expect(fonts["--font-accent"]).toMatch(/Jersey.?10/i);
  expect(fonts["--font-mono"]).toMatch(/Martian.?Mono/i);
  const loaded = await page.locator("html").evaluate(async (root, families) => {
    const heading = root.querySelector("h1")!;
    const accent = heading.querySelector("em")!;
    const faces = await Promise.all([
      document.fonts.load(`540 1rem ${getComputedStyle(heading).fontFamily}`),
      document.fonts.load(`400 1rem ${getComputedStyle(accent).fontFamily}`),
      document.fonts.load(`500 1rem ${families["--font-mono"]}`),
    ]);
    return faces.map(fonts => fonts.some(font => font.status === "loaded"));
  }, fonts);
  expect(loaded).toEqual([true, true, true]);
  await expect(page.locator("h1 em")).toHaveCSS("text-transform", "uppercase");
  await expect(page.locator("h1")).toHaveCSS("font-stretch", "84%");
  for (const path of ["/world/stories-shelf.html", "/world/news-paper.html"]) {
    await page.goto(path);
    // The shelf body is set in mono by design; the reader uses Mona Sans. Both must come from the local font files.
    await expect(page.locator("body")).toHaveCSS("font-family", /Mona Sans|Martian Mono/);
  }
  expect(externalFontRequests).toEqual([]);
});
