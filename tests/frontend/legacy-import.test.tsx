// @vitest-environment jsdom
import "./setup";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LegacyImportPanel } from "@/admin/LegacyImportPanel";

test("legacy import announces progress, totals and the reasons for findings", async () => {
  const counts = {
    students: { created: 2, updated: 1, skipped: 0, conflict: 0 },
    projects: { created: 0, updated: 0, skipped: 0, conflict: 0 },
    companies: { created: 0, updated: 0, skipped: 0, conflict: 0 },
    collaborations: { created: 0, updated: 0, skipped: 1, conflict: 1 },
  };
  const report = {
    counts,
    validation: {
      source_counts: { students: 3, projects: 0, companies: 0, collaborations: 1 },
      duplicate_student_candidates: [], broken_references: [], unclaimed_profiles: [],
    },
    issues: [{ entity: "collaborations", legacy_id: "row-1", code: "missing_company", reference: "company-1" }],
  };
  let finish!: (response: Response) => void;
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ ...report, dryRun: true }))
    .mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
  render(<LegacyImportPanel />);
  const file = new File(["{}"], "export.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => "{}" });
  fireEvent.change(screen.getByLabelText("Legacy export"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "Dry run" }));
  expect(await screen.findByRole("heading", { name: "Dry-run report" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Import" }));
  expect(screen.getByRole("status")).toHaveTextContent("Importing the legacy export");
  expect(screen.getByRole("button", { name: "Importing…" })).toBeDisabled();
  finish(Response.json({ ...report, dryRun: false }));
  expect(await screen.findByText(/Import complete/)).toHaveTextContent("Created 2, updated 1, skipped 1. Errors and warnings 1.");
  expect(screen.getByText(/row-1.*missing company.*company-1/)).toBeVisible();
});
