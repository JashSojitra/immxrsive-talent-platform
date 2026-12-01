// @vitest-environment jsdom
import "./setup";
import { expect, test, vi } from "vitest";
import { buildShowcase } from "@/components/world/engine/buildings";

test("Showcase Lab draws four canvas panels and only filled panels link to projects", () => {
  const fillText = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(), strokeRect: vi.fn(), fillText,
  } as never);
  const { group } = buildShowcase([
    { id: "prototype", title: "Published prototype", summary: "", domain: "XR", tags: [], thumbnail: null },
  ]);
  const panels = [0, 1, 2, 3].map(index => group.getObjectByName(`showcase-exhibit:${index}`)!);
  expect(panels.map(panel => panel.children.map(face => face.userData.projectHref))).toEqual([
    ["/projects/prototype", "/projects/prototype"],
    [undefined, undefined],
    [undefined, undefined],
    [undefined, undefined],
  ]);
  expect(fillText.mock.calls.map(([text]) => text)).toEqual([
    "EXHIBIT 01", "Published prototype", "EXHIBIT 02", "Coming soon",
    "EXHIBIT 03", "Coming soon", "EXHIBIT 04", "Coming soon",
  ]);
});
