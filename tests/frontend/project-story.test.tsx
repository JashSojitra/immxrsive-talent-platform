// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ProjectStory } from "@/components/project-detail/ProjectStory";

test("answers appear under the five questions in order, and blank ones are hidden", () => {
  render(<ProjectStory story={{ problem: "Mistakes on high-voltage batteries are dangerous.", audience: "", demo: "Find the fault, lock out, test.", whyXr: "Make mistakes safely.", outcome: "Training for your own procedures.", note: "" }} />);
  const questions = screen.getAllByRole("term").map(term => term.textContent?.replace(/^\d+/, ""));
  expect(questions).toEqual(["What is the problem?", "What do you do in the demo?", "Why is XR a good way to solve it?", "What could this lead to for a partner?"]);
  expect(screen.queryByText("Who has it?")).toBeNull();
  expect(screen.queryByText(/Please note/)).toBeNull();
});

test("a caveat is shown when supplied, and nothing renders without answers", () => {
  const { rerender, container } = render(<ProjectStory story={{ note: "Concept demo with invented data." }} />);
  expect(screen.getByText(/Concept demo with invented data/)).toBeVisible();
  rerender(<ProjectStory story={{}} />);
  expect(container).toBeEmptyDOMElement();
});
