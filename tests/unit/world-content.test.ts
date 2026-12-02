import { expect, test } from "vitest";
import { launch } from "@/config/launch";

import { latLonToUnit, places, tourOrder, allWorldPlaces } from "@/components/world/world-content";

test("every world place is unique, on the planet and part of the tour", () => {
  const ids = places.map(place => place.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect([...tourOrder].sort()).toEqual([...ids].sort());
  for (const place of places) {
    expect(place.lat).toBeGreaterThanOrEqual(-90);
    expect(place.lat).toBeLessThanOrEqual(90);
    expect(Math.abs(place.lon)).toBeLessThanOrEqual(180);
  }
});

test("world links are either internal routes or HTTPS pages opened as external", () => {
  for (const place of places) {
    for (const link of place.links) {
      if (link.external) expect(link.href).toMatch(/^https:\/\//);
      else expect(link.href).toMatch(/^\/[a-z/-]*$/);
    }
  }
});

test("static world content has a story placeholder and no bundled showcase projects", () => {
  const stories = allWorldPlaces.find(place => place.id === "stories")!.stories!;
  const students = stories.filter(story => story.kind === "student");
  expect(students).toHaveLength(0);
  expect(stories.filter(story => story.kind === "coming-soon").length).toBeGreaterThan(0);

  expect(places.find(place => place.id === "showcase")).not.toHaveProperty("showcase");
});

test("latitude/longitude map to unit vectors with the hub on the north pole", () => {
  const [x, y, z] = latLonToUnit(90, 0);
  expect(x).toBeCloseTo(0);
  expect(y).toBeCloseTo(1);
  expect(z).toBeCloseTo(0);
  for (const place of places) {
    const v = latLonToUnit(place.lat, place.lon);
    expect(Math.hypot(...v)).toBeCloseTo(1);
  }
});

test("the Industry Dock is gone and the Stories House follows the student stories switch", () => {
  expect(places.map(place => place.name)).not.toContain("Industry Dock");
  expect(places.some(place => place.id === "stories")).toBe(launch.showStudentStories);
  expect(tourOrder.includes("stories")).toBe(launch.showStudentStories);
});
