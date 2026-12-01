// @vitest-environment jsdom

import "./setup";
import { render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { INDUSTRY_INTAKE_URL } from "@/config/launch";
import { FloatingCollaboration } from "@/components/layout/FloatingCollaboration";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteNavigation } from "@/components/layout/SiteNavigation";

vi.mock("next/navigation", () => ({ usePathname: () => "/showcase" }));

test("public navigation and footer surface the showcase while launch directories are hidden", () => {
  render(<><SiteNavigation accountLinks={[]} /><SiteFooter /><FloatingCollaboration /></>);
  const main = within(screen.getByRole("navigation", { name: "Main navigation" }));
  const footer = within(screen.getByRole("navigation", { name: "Footer navigation" }));
  expect(main.getByRole("link", { name: "Showcase" })).toHaveAttribute("aria-current", "page");
  expect(footer.getByRole("link", { name: "Experience the showcase" })).toHaveAttribute("href", "/showcase");
  for (const path of ["/talent", "/projects", "/partners"]) {
    expect(document.querySelector(`a[href="${path}"]`)).toBeNull();
  }
  const floating = screen.getByRole("link", { name: "Propose a collaboration" });
  expect(floating).toHaveAttribute("href", INDUSTRY_INTAKE_URL);
  expect(floating).toHaveAttribute("target", "_blank");
  expect(floating).toHaveAttribute("rel", "noopener noreferrer");
});
