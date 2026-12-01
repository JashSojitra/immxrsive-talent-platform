// @vitest-environment jsdom
import "./setup";
import { afterEach, expect, test, vi } from "vitest";
import * as THREE from "three";
import { buildNewsstand } from "@/components/world/engine/buildings";
import type { NewsPaper } from "@/updates/world-content";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function recordingCanvas() {
  const fillText = vi.fn();
  const context = { fillRect: vi.fn(), fillText, measureText: (s: string) => ({ width: s.length * 15 }) };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  return fillText;
}

const edition = (i: number): NewsPaper => ({
  title: `Test paper ${i}`, date: "2026-11-30T16:00:00Z",
  excerpt: "Test excerpt", href: `/updates/test-${i}`, category: "event", cover: null,
});

test("Newsstand prints up to five editions on bounded textures and adds no lights", () => {
  const printed = recordingCanvas();
  const rack = buildNewsstand(Array.from({ length: 8 }, (_, i) => edition(i)));
  let triangles = 0;
  const maps = new Set<THREE.Texture>();
  const editions = new Set<string>();
  rack.group.traverse(object => {
    expect(object).not.toBeInstanceOf(THREE.Light);
    if (object instanceof THREE.Mesh) {
      triangles += (object.geometry.index?.count ?? object.geometry.getAttribute("position").count) / 3;
      if (object.material.map) maps.add(object.material.map);
      if (object.userData.paperHref) editions.add(object.userData.paperHref);
    }
  });
  expect(triangles).toBeLessThan(500);
  expect(editions.size).toBe(5);
  expect(maps.size).toBe(6);
  for (const map of maps) {
    const canvas = map.image as HTMLCanvasElement;
    expect(canvas.width).toBeLessThanOrEqual(512);
    expect(canvas.height).toBeLessThanOrEqual(704);
  }
  const text = printed.mock.calls.map(args => args[0]);
  expect(text).toEqual(expect.arrayContaining(["THE XR TIMES", "November 30, 2026", "EVENT", "Test paper 4"]));
  expect(text).not.toContain("Test paper 5");
});

test("Empty slots show folded placeholders and have no article target", () => {
  const printed = recordingCanvas();
  const rack = buildNewsstand([]);
  expect(rack.group.children.filter(object => object instanceof THREE.Group)).toHaveLength(5);
  expect(printed).toHaveBeenCalledWith("MORE NEWS SOON", expect.any(Number), expect.any(Number));
  rack.group.traverse(object => expect(object.userData.paperHref).toBeUndefined());
});

test("Highlight lifts the selected edition and respects reduced motion", () => {
  recordingCanvas();
  const rack = buildNewsstand([edition(0)]);
  const sheet = rack.group.children.find(object => object instanceof THREE.Group)!;
  const rest = sheet.position.z;
  rack.highlightPaper?.(edition(0).href, false);
  rack.update(0, 0.05);
  expect(sheet.position.z).toBeGreaterThan(rest);
  rack.highlightPaper?.(edition(0).href, true);
  rack.update(0, 0.05);
  expect(sheet.position.z).toBe(rest);
});


test("A bounded cover loads after the text and updates the sheet once", () => {
  const context = { fillRect: vi.fn(), fillText: vi.fn(), drawImage: vi.fn(), measureText: () => ({ width: 300 }) };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  const images: CoverImage[] = [];
  class CoverImage {
    naturalWidth = 640;
    naturalHeight = 360;
    onload: (() => void) | null = null;
    src = "";
    constructor() { images.push(this); }
  }
  vi.stubGlobal("Image", CoverImage);
  const url = "/media/1632fa61-9d79-42e8-9cd2-08d3fb80a7dd?variant=directory";
  const paper = edition(0);
  const rack = buildNewsstand([{ ...paper, cover: { url, alt: "Sample cover" } }]);
  const sheet = rack.group.getObjectsByProperty("type", "Mesh").find(mesh => mesh.userData.paperHref === paper.href) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const texture = sheet.material.map!;
  const version = texture.version;
  expect(context.fillText).toHaveBeenCalledWith("THE XR TIMES", expect.any(Number), expect.any(Number), expect.any(Number));
  expect(context.drawImage).not.toHaveBeenCalled();
  const image = images[0];
  expect(image.src).toBe(url);
  image.onload?.();
  expect(context.drawImage).toHaveBeenCalledTimes(1);
  expect(texture.version).toBe(version + 1);
  expect(image.onload).toBeNull();
});
