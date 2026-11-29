// @vitest-environment jsdom

import "./setup";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { GitHubSignInButton } from "@/components/auth/GitHubSignInButton";
import { SignOutButton } from "@/components/auth/SignOutButton";

const { routerRefresh, routerReplace, signInSocial, signOut } = vi.hoisted(() => ({
  routerRefresh: vi.fn(),
  routerReplace: vi.fn(),
  signInSocial: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefresh, replace: routerReplace }),
}));

vi.mock("@/auth/client", () => ({
  authClient: {
    signIn: { social: signInSocial },
    signOut,
  },
}));

describe("student authentication controls", () => {
  beforeEach(() => {
    signInSocial.mockReset();
    signOut.mockReset();
    routerRefresh.mockReset();
    routerReplace.mockReset();
  });

  test("starts GitHub sign-in with a plain same-origin link, never a client fetch", async () => {
    const user = userEvent.setup();
    render(<GitHubSignInButton configured callbackURL="/student/dashboard" />);
    await user.tab();
    const link = screen.getByRole("link", { name: "Continue with GitHub" });
    expect(link).toHaveFocus();
    const href = new URL(link.getAttribute("href")!, "https://immxrsive.example");
    expect(href.pathname).toBe("/auth/github/start");
    expect(href.pathname).not.toMatch(/social|track|ads/);
    expect(Object.fromEntries(href.searchParams)).toEqual({ callbackURL: "/student/dashboard", errorCallbackURL: "/student/sign-in?error=oauth" });
    await user.click(link);
    expect(signInSocial).not.toHaveBeenCalled();
  });

  test("staff sign-in keeps its own return paths", () => {
    render(<GitHubSignInButton configured callbackURL="/admin/projects" errorCallbackURL="/admin/sign-in?error=oauth" />);
    const href = new URL(screen.getByRole("link", { name: "Continue with GitHub" }).getAttribute("href")!, "https://immxrsive.example");
    expect(href.searchParams.get("callbackURL")).toBe("/admin/projects");
    expect(href.searchParams.get("errorCallbackURL")).toBe("/admin/sign-in?error=oauth");
  });

  test("is unavailable without a link when server configuration is absent", () => {
    render(<GitHubSignInButton configured={false} callbackURL="/student/dashboard" />);
    const link = screen.getByRole("link", { name: "Continue with GitHub" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
  });

  test("calls the server-backed sign-out endpoint and reports failures", async () => {
    signOut.mockResolvedValue({ data: null, error: { message: "internal" } });
    const user = userEvent.setup();
    render(<SignOutButton />);

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledOnce();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign out failed. Please try again.",
    );
    expect(routerReplace).not.toHaveBeenCalled();
  });

  test("returns to sign-in after a successful sign-out", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    const user = userEvent.setup();
    render(<SignOutButton />);

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(routerReplace).toHaveBeenCalledWith("/student/sign-in");
    expect(routerRefresh).toHaveBeenCalledOnce();
  });
});
