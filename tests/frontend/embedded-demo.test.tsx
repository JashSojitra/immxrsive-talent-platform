// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ProjectDemo } from "@/components/project-detail/ProjectDemo";
import { DEMO_FIXTURE } from "@/projects/evidence-url";

const scrollIntoView = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  scrollIntoView.mockClear();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function launchDemo() {
  const view = render(<ProjectDemo title="Industrial Safety VR Trainer" assets={[
    { type: "playable", url: DEMO_FIXTURE, label: "Demo" },
  ]} />);
  fireEvent.click(screen.getByRole("button", { name: /play demo/i }));
  return { ...view, region: screen.getByRole("region", { name: /playable demo/i }), frame: screen.getByTitle(/playable demo/i) };
}

test("launch focuses the frame region, shows live state, and never opens a collaboration popup", () => {
  const { region, frame } = launchDemo();
  expect(region).toHaveFocus();
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
  expect(screen.getByText("Cursor inside the demo scrolls the demo · Outside scrolls the page")).toBeInTheDocument();
  expect(frame).toHaveAttribute("src", DEMO_FIXTURE);
  expect(screen.getByRole("status")).toHaveTextContent("Loading the demo");
  fireEvent.load(frame);
  expect(screen.getByRole("status")).toHaveTextContent("Demo is live");
  act(() => vi.advanceTimersByTime(60_000));
  // The site-wide floating button is the single collaboration entry point.
  expect(screen.queryByRole("complementary", { name: "Industry collaboration" })).toBeNull();
  expect(region).toHaveFocus();
});

test("reduced motion scrolls instantly", () => {
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("reduced-motion") })));
  launchDemo();
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
});
