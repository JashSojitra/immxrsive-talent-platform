// @vitest-environment jsdom
import "./setup";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { LaunchCleanupPanel } from "@/admin/LaunchCleanupPanel";
import type { CleanupCandidate } from "@/admin/launch-cleanup-policy";

test("changing the review selection invalidates preview and confirmation", async () => {
  const user = userEvent.setup();
  const candidate: CleanupCandidate = {
    key: "project:P01", kind: "project", title: "Sample project", status: "published", createdAt: null,
    creator: null, linked: false, suggested: true, reason: "Directory fixture ID",
  };
  const root = render(<LaunchCleanupPanel initial={{ candidates: [candidate], batchId: null }} />);
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
    token: "preview-token", effects: [{ ...candidate, effect: "Unpublish project" }],
  }));
  const box = screen.getByRole("checkbox", { name: "Select Sample project" });
  expect(box).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Preview" }));
  expect(await screen.findByText("Sample project · Unpublish project")).toBeInTheDocument();
  const remove = screen.getByRole("button", { name: "Remove from site" });
  expect(remove).toBeDisabled();
  await user.type(screen.getByLabelText("Type REMOVE to confirm"), "REMOVE");
  expect(remove).toBeEnabled();
  await user.click(box);
  expect(remove).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Preview" })).toBeDisabled();
  expect(fetcher).toHaveBeenCalledTimes(1);
  root.unmount();
});
