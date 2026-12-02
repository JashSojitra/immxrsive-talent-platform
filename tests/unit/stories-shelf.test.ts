import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const shelf = readFileSync(new URL("../../public/world/stories-shelf.html", import.meta.url), "utf8");

test("the Stories House shelf keeps the MIT attribution and loads three.js locally", () => {
  expect(shelf).toContain("@designcodeio/threeui@1.2.0, MIT License, Copyright (c) 2026 Meng To");
  expect(shelf).not.toContain("cdn.jsdelivr.net");
  for (const file of [
    "build/three.module.min.js",
    "examples/jsm/controls/OrbitControls.js",
    "examples/jsm/environments/RoomEnvironment.js",
    "examples/jsm/geometries/RoundedBoxGeometry.js",
    "examples/jsm/lights/RectAreaLightUniformsLib.js",
  ]) expect(existsSync(new URL(`../../public/world/vendor/three-0.165.0/${file}`, import.meta.url))).toBe(true);
});

test("the shelf shows only real student content and explicit placeholders", () => {
  for (const name of ["Codex", "Claude Code", "Cursor", "Antigravity", "Figma", "Framer", "Xcode", "Working Volumes"]) {
    expect(shelf).not.toContain(name);
  }
  expect(shelf).not.toContain('"title": "Jash Sojitra"');
  expect(shelf).toContain('fetch("/api/world/stories"');
  expect(shelf).toContain('type: "immxrsive:open-story"');
  expect(shelf).toContain('link.target = "_top"');
  expect(shelf).toContain("const storiesPromise = loadPublishedStories()");
  expect(shelf).toContain("await storiesPromise");
  expect(shelf.match(/"title": "Coming Soon"/g)).toHaveLength(7);
  expect(shelf).toContain('const COVER_ATLAS_DATA = "";');
  expect(existsSync(new URL("../../public/world/students/jash-sojitra.jpg", import.meta.url))).toBe(true);
});

test("shelf avatar styles preserve a circle in both pointer labels and the static fallback", () => {
  expect(shelf).toContain("flex: 0 0 44px");
  expect(shelf).toContain("width: 96px; height: 96px; aspect-ratio: 1; object-fit: cover; border-radius: 50%");
});

test("shelf text and canvas labels use the bundled site fonts", () => {
  expect(shelf).toContain('href="./fonts.css"');
  expect(shelf).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  for (const family of ["Mona Sans", "Martian Mono"]) {
    expect(shelf).toMatch(new RegExp(`document\\.fonts\\.load\\('[^']+"${family}"'`));
  }
});
