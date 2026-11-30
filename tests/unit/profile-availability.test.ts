import { describe, expect, test } from "vitest";
import { publicAvailabilityState } from "@/profile/availability";

describe("public portfolio availability", () => {
  const today = new Date("2026-11-30T23:59:00Z");

  test.each([
    ["2025-12-01", "active-talent"], // 364 days
    ["2025-11-30", "active-talent"], // 365 days
    ["2025-11-29", "stale"], // 366 days
    ["2026-12-01", "stale"],
    [null, "stale"],
  ])("projects confirmation %s as %s", (confirmed, expected) => {
    expect(publicAvailabilityState("active-talent", confirmed, today)).toBe(expected);
  });

  test("showcase availability does not depend on a confirmation date", () => {
    expect(publicAvailabilityState("showcase-only", null, today)).toBe("showcase-only");
  });
});
