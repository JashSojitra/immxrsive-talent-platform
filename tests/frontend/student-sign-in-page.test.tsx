// @vitest-environment jsdom
import "./setup";
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

vi.mock("@/auth/auth", () => ({ isGitHubAuthConfigured: true }));
vi.mock("@/auth/server", () => ({ getAuthenticatedUser: async () => null }));
vi.mock("@/components/auth/GitHubSignInButton", () => ({ GitHubSignInButton: () => <a href="/auth/github/start">Continue with GitHub</a> }));
import StudentSignInPage from "@/app/student/sign-in/page";

test("student access heading remains release-neutral", async () => {
  render(await StudentSignInPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText("Student access", { exact: true })).toBeInTheDocument();
  expect(screen.queryByText(/Release \d/i)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Continue with GitHub" })).toBeInTheDocument();
});
