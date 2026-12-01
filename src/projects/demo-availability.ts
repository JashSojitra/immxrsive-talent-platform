export const DEMO_AVAILABILITIES = ["available", "unavailable", "archived", "replaced"] as const;
export type DemoAvailability = typeof DEMO_AVAILABILITIES[number];
export type DemoAvailabilitySettings = { availability: DemoAvailability; replacementUrl: string | null };

export const demoAvailabilityMessages = {
  unavailable: "This demo is currently unavailable.",
  archived: "This build has been archived.",
  replaced: "This build has been replaced.",
};
