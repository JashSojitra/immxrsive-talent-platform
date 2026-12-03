// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { WorldListView } from "@/components/world/WorldExperience";
import { places, allWorldPlaces } from "@/components/world/world-content";
import { launch } from "@/config/launch";

test("the accessible list view renders every place with its real content", () => {
  render(<WorldListView />);
  expect(screen.getByRole("heading", { level: 1, name: "ImmXrsive World" })).toBeInTheDocument();
  for (const place of places) expect(screen.getByRole("heading", { level: 2, name: place.title })).toBeInTheDocument();

  expect(screen.getByText("News coming soon")).toBeVisible();
  if (launch.showStudentStories) {
    const stories = screen.getByRole("list", { name: "Student stories" });
    expect(within(stories).queryByText("Jash Sojitra")).toBeNull();
    expect(within(stories).getAllByText("Story coming soon").length).toBeGreaterThan(0);
  } else expect(screen.queryByRole("list", { name: "Student stories" })).toBeNull();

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

test("the list fallback includes the story spread content and its article link", () => {
  const story = {
    kind: "student" as const, name: "Fixture student", role: "Student", initials: "FS", preview: "Story excerpt",
    highlights: [{ title: "Published story", date: "2025-01-02T12:00:00Z", excerpt: "Story excerpt",
      href: "/updates/published-story", category: "student_success" as const,
      cover: { url: "/media/00000000-0000-4000-8000-000000000001?variant=directory", alt: "Story cover" },
    }],
  };
  const storiesPlace = allWorldPlaces.find(place => place.id === "stories")!;
  render(<WorldListView places={[...places.filter(place => place.id !== "stories"), { ...storiesPlace, stories: [story] }]} />);
  const list = within(screen.getByRole("list", { name: "Student stories" }));
  fireEvent.click(list.getByText("Open highlights"));
  expect(list.getByRole("img", { name: "Story cover" })).toBeVisible();
  expect(list.getByRole("heading", { name: "Published story" })).toBeVisible();
  expect(list.getByText("Story excerpt")).toBeVisible();
  expect(list.getByText("January 2, 2025")).toBeVisible();
  expect(list.getByRole("link", { name: "Read the full story" })).toHaveAttribute("href", "/updates/published-story");
});
