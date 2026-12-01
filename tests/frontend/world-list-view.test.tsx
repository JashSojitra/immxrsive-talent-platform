// @vitest-environment jsdom
import "./setup";
import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { WorldListView } from "@/components/world/WorldExperience";
import { places } from "@/components/world/world-content";

test("the accessible list view renders every place with its real content", () => {
  render(<WorldListView />);
  expect(screen.getByRole("heading", { level: 1, name: "ImmXrsive World" })).toBeInTheDocument();
  for (const place of places) expect(screen.getByRole("heading", { level: 2, name: place.title })).toBeInTheDocument();

  const stories = screen.getByRole("list", { name: "Student stories" });
  expect(within(stories).queryByText("Jash Sojitra")).toBeNull();
  expect(screen.getByText("News coming soon")).toBeVisible();
  expect(within(stories).getAllByText("Story coming soon").length).toBeGreaterThan(0);

  expect(screen.getByText("Featured work coming soon")).toBeVisible();
  expect(screen.queryByRole("list", { name: "Showcase projects" })).not.toBeInTheDocument();

  expect(screen.getByRole("img", { name: /QR code that opens the ImmXrsive platform/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Algoma University/ })).toHaveAttribute("rel", "noopener noreferrer");
});

test("the list fallback links featured work in exhibit order", () => {
  const showcase = [
    { id: "second-alphabetically", title: "Zebra prototype", summary: "Public summary", domain: "XR", tags: ["WebXR"], thumbnail: null },
    { id: "first-alphabetically", title: "Air prototype", summary: "Another summary", domain: "XR", tags: [], thumbnail: null },
  ];
  render(<WorldListView places={places.map(place => place.id === "showcase" ? { ...place, showcase } : place)} />);
  const list = within(screen.getByRole("list", { name: "Showcase projects" }));
  expect(list.getAllByRole("link").map(link => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Zebra prototype", "/projects/second-alphabetically"],
    ["Air prototype", "/projects/first-alphabetically"],
  ]);
  expect(list.getByText("Public summary")).toBeVisible();
  expect(list.getByText("WebXR")).toBeVisible();
  expect(screen.queryByText("Featured work coming soon")).not.toBeInTheDocument();
});
