// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ProjectDemo } from "@/components/project-detail/ProjectDemo";
import { COLLABORATION_DELAY_MS } from "@/components/project-detail/EmbeddedDemo";
import { DEMO_FIXTURE } from "@/projects/evidence-url";
import { INDUSTRY_INTAKE_URL } from "@/config/launch";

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

test.each(["Escape", "close button"])("launch focuses the frame region and the delayed prompt closes with %s", method => {
  const { region, frame } = launchDemo();
  expect(region).toHaveFocus();
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
  expect(screen.getByText("Cursor inside the demo scrolls the demo · Outside scrolls the page")).toBeInTheDocument();
  expect(frame).toHaveAttribute("src", DEMO_FIXTURE);
  expect(screen.getByRole("status")).toHaveTextContent("Loading the demo");
  fireEvent.load(frame);
  expect(screen.getByRole("status")).toHaveTextContent("Demo is live");
  act(() => vi.advanceTimersByTime(COLLABORATION_DELAY_MS - 1));
  expect(screen.queryByRole("complementary", { name: "Industry collaboration" })).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(region).toHaveFocus();
  expect(screen.getByRole("link", { name: "Propose a collaboration" })).toHaveAttribute("href", INDUSTRY_INTAKE_URL);
  if (method === "Escape") fireEvent.keyDown(region, { key: "Escape" });
  else fireEvent.click(screen.getByRole("button", { name: "Close collaboration prompt" }));
  expect(screen.queryByRole("complementary", { name: "Industry collaboration" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry demo" }));
  fireEvent.load(screen.getByTitle(/playable demo/i));
  act(() => vi.advanceTimersByTime(COLLABORATION_DELAY_MS));
  expect(screen.queryByRole("complementary", { name: "Industry collaboration" })).toBeNull();
});

test("reduced motion scrolls instantly and an unloaded demo keeps the prompt closed", () => {
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("reduced-motion") })));
  const { unmount } = launchDemo();
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
  act(() => vi.advanceTimersByTime(COLLABORATION_DELAY_MS));
  expect(screen.queryByRole("complementary", { name: "Industry collaboration" })).toBeNull();
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
