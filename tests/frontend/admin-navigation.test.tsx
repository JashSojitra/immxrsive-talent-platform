// @vitest-environment jsdom
import "./setup";
import { render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/projects/new" }));
import { AdminNavigation } from "@/admin/AdminNavigation";

test("admin navigation highlights the specific destination and shows eligible actions", () => {
  render(<AdminNavigation role="platform_super_admin" />);
  expect(screen.getByRole("link", { name: "Create project" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Project library" })).not.toHaveAttribute("aria-current");
  expect(screen.getByRole("link", { name: "Staff access" })).toBeInTheDocument();
  const nav = screen.getByRole("navigation", { name: "Administration" });
  for (const name of ["Content", "Projects", "People", "Site & launch", "System"]) {
    expect(within(nav).getByRole("region", { name })).toBeVisible();
  }
  expect(within(screen.getByRole("region", { name: "Site & launch" })).getByRole("link", { name: "Launch cleanup" }))
    .toHaveAttribute("href", "/admin/launch-cleanup");
});

test("curator navigation omits write and role administration actions", () => {
  render(<AdminNavigation role="xr_curator" />);
  expect(screen.queryByRole("link", { name: "Create project" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Staff access" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Project library" })).toBeInTheDocument();
});

test("XR administrators cannot see launch cleanup", () => {
  render(<AdminNavigation role="xr_admin" />);
  expect(screen.queryByRole("link", { name: "Launch cleanup" })).not.toBeInTheDocument();
});
