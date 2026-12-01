// @vitest-environment jsdom
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import { paperAction } from "@/components/world/paper-message";

const html = readFileSync("public/world/news-paper.html", "utf8");

test("The verified adapter regenerates the checked-in article reader byte for byte", () => {
  const regenerated = execFileSync("python3", ["scripts/threeui/adapt-3d-paper.py",
    "third_party/threeui/3d-paper-source.md", "-"], { encoding: "utf8" });
  expect(regenerated).toBe(html);
  expect(html).toContain("8ec1b71c0dbc");
  expect(html).toContain("SPDX-License-Identifier: MIT");
  expect(html).not.toContain("fonts.googleapis.com");
  for (const field of ["category", "date", "headline", "excerpt"]) {
    expect(html).toContain(`id="${field}"`);
    expect(html).toContain(`article.${field}`);
  }
});

test.each([true, false])("The static article renders as text (explicit static mode: %s)", staticView => {
  const params = new URLSearchParams({
    category: "event", date: "November 30, 2026", headline: "<em>XR in Brampton</em>",
    excerpt: "A public event for XR creators.", href: "/updates/xr-in-brampton",
  });
  if (staticView) params.set("static", "");
  const document = new DOMParser().parseFromString(html, "text/html");
  const canvas = document.querySelector("canvas")!;
  const grain = { createImageData: () => ({ data: new Uint8Array(160 * 160 * 4) }), putImageData() {} };
  const createElement = document.createElement.bind(document);
  document.createElement = ((tag: string) => {
    const element = createElement(tag);
    if (element instanceof HTMLCanvasElement) {
      element.getContext = (() => grain) as unknown as typeof element.getContext;
      element.toDataURL = () => "data:image/png;base64,";
    }
    return element;
  }) as typeof document.createElement;
  canvas.getContext = () => null;
  const window = { get parent() { return this; }, addEventListener() {}, THREE: {} };
  runInNewContext(document.scripts[1].textContent!, {
    document, window, THREE: window.THREE, URLSearchParams,
    location: { search: `?${params}` },
  });
  const article = document.querySelector("article")!;
  expect(article.textContent).toContain("THE XR TIMES");
  expect(article.textContent).toContain("EVENT");
  expect(article.querySelector("time")?.textContent).toBe("November 30, 2026");
  expect(article.querySelector("h1")?.textContent).toBe("<em>XR in Brampton</em>");
  expect(article.querySelector("em")).toBeNull();
  expect(article.textContent).toContain("A public event for XR creators.");
  expect(document.body.classList.contains("scene-ready")).toBe(false);
  expect(document.getElementById("read")?.hidden).toBe(false);
});

test("Only the selected article and its opaque-origin iframe may request navigation", () => {
  const frame = {} as Window;
  const href = "/updates/xr-in-brampton";
  const event = { origin: "null", source: frame, data: { type: "immxrsive:paper-read", href, channel: "token" } };
  expect(paperAction(event, frame, "token", href)).toBe("read");
  expect(paperAction({ ...event, origin: "https://evil.test" }, frame, "token", href)).toBeNull();
  expect(paperAction({ ...event, source: {} as Window }, frame, "token", href)).toBeNull();
  expect(paperAction(event, frame, "other", href)).toBeNull();
  expect(paperAction(event, frame, "token", "/updates/another-edition")).toBeNull();
  for (const route of ["/updates/../admin", "/students/test", "//evil.test", "/updates/%2e%2e/admin"]) {
    expect(paperAction({ ...event, data: { ...event.data, href: route } }, frame, "token", route)).toBeNull();
  }
});
