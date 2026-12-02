import { expect, test } from "vitest";
import { canLaunchCleanup, cleanupSuggestion } from "@/admin/launch-cleanup-policy";
import { gradingIdentities } from "@/fixtures/grading-identities";

test("only the platform super administrator can run launch cleanup", () => {
  expect(canLaunchCleanup("platform_super_admin")).toBe(true);
  for (const role of ["xr_admin", "xr_curator", "student", null]) expect(canLaunchCleanup(role)).toBe(false);
});

test("fixture and QA matches suggest cleanup while account links and recent staff creation protect records", () => {
  const defaults = { student: false, staffUI: false, linked: false, createdAt: null, fixture: null, title: "Research portfolio" };
  const now = Date.parse("2026-12-01T12:00:00Z");
  for (const title of ["Demo", "peer-QA", "Team08 Project", "Repo import test", "Test Story", "Sample update", "Lorem ipsum", "Example partner"]) {
    expect(cleanupSuggestion({ ...defaults, title }, now)).toMatchObject({ suggested: true });
  }
  for (const title of ["Demonstration", "Contest", "Latest", "Sampleson", "Research portfolio"]) {
    expect(cleanupSuggestion({ ...defaults, title }, now)).toMatchObject({ suggested: false });
  }
  const fixture = { ...defaults, fixture: "Grading fixture identity" };
  expect(cleanupSuggestion(fixture, now)).toEqual({ suggested: true, reason: "Grading fixture identity" });
  expect(cleanupSuggestion({ ...fixture, student: true, linked: true }, now)).toEqual({ suggested: false, reason: "Linked student account" });
  expect(cleanupSuggestion({ ...fixture, staffUI: true, createdAt: "2026-11-24T12:00:00Z" }, now).suggested).toBe(false);
  expect(cleanupSuggestion({ ...fixture, staffUI: true, createdAt: "2026-11-24T11:59:59Z" }, now).suggested).toBe(true);
  expect(gradingIdentities.students).toEqual(expect.arrayContaining(["LS01", "SC001"]));
  expect(gradingIdentities.companies.length).toBeGreaterThan(0);
  expect(gradingIdentities.collaborations.length).toBeGreaterThan(0);
});
