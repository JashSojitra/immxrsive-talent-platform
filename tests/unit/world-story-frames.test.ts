// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import * as THREE from "three";
import { buildBuildings, buildStories } from "@/components/world/engine/buildings";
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

test("the Stories House sculpture clears the roof even at the low point of its animation", () => {
  const building = buildStories();
  const dome = building.group.getObjectByName("stories-dome")!;
  const sculpture = building.group.getObjectByName("stories-sculpture")!;
  building.update(3 * Math.PI / (2 * 1.1), 0);
  expect(new THREE.Box3().setFromObject(sculpture).min.y)
    .toBeGreaterThan(new THREE.Box3().setFromObject(dome).max.y);
});

test("the Algoma facade sign spans the tower and sits beyond its glass bay", () => {
  const building = buildBuildings().find(b => b.id === "queen")!;
  const sign = building.group.getObjectByName("algoma-university-sign") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  expect(sign.geometry.parameters.width).toBeGreaterThan(8);
  expect(sign.position.z).toBeGreaterThan(-1.83);
  expect(sign.material.toneMapped).toBe(false);
  const sideSign = building.group.getObjectByName("algoma-university-side-sign")!;
  expect(sideSign.position.x).toBeLessThan(-4.2);
  expect(sideSign.rotation.y).toBe(-Math.PI / 2);
});
