export const availabilityStates = ["active-talent", "showcase-only"] as const;
export type AvailabilityState = (typeof availabilityStates)[number];
export type PublicAvailabilityState = AvailabilityState | "stale";

export const availabilityLabels: Record<PublicAvailabilityState, string> = {
  "active-talent": "Active Talent",
  "showcase-only": "Showcase Only",
  stale: "Availability not recently confirmed",
};

export function utcDate(now: Date) {
  return now.toISOString().slice(0, 10);
}

export function publicAvailabilityState(
  state: AvailabilityState,
  confirmed: string | null,
  now = new Date(),
): PublicAvailabilityState {
  if (state === "showcase-only") return state;
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - 365);
  return confirmed && confirmed >= utcDate(cutoff) && confirmed <= utcDate(now)
    ? "active-talent" : "stale";
}
