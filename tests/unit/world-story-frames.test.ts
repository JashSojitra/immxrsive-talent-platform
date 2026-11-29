// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import * as THREE from "three";
import { buildStories } from "@/components/world/engine/buildings";
import type { StoryVolume } from "@/updates/world-content";
const sources: string[] = [];
const context = new Proxy({}, { get: (_, key) => key === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {} });
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context) as unknown as typeof HTMLCanvasElement.prototype.getContext);
vi.stubGlobal("Image", class { set src(value: string) { sources.push(value); } });
afterEach(() => { sources.length = 0; });
const story = (name: string): StoryVolume => ({ name, role: "Developer", photoUrl: `/media/${name}`, href: `/updates/${name}`, excerpt: "Story" });
test("the two facade frames take the first two published API volumes and retain their story destinations", () => {
  const building = buildStories([story("newest"), story("second"), story("third")]);
  const frames = building.group.children.filter(c => c.name.startsWith("story-frame:")) as THREE.Mesh[];
  expect(frames).toHaveLength(5);
  expect(frames.map(f => f.userData.storyHref)).toEqual(["/updates/newest", "/updates/second", undefined, undefined, undefined]);
  expect(sources).toEqual(["/media/newest", "/media/second", ...Array(3).fill("/branding/immxrsive-icon-reverse.svg")]);
});
test("zero published stories fills every frame with the official XR mark and no person", () => {
  const building = buildStories([]);
  expect(sources).toEqual(Array(5).fill("/branding/immxrsive-icon-reverse.svg"));
  expect(building.group.children.filter(c => c.userData.storyHref)).toHaveLength(0);
});
