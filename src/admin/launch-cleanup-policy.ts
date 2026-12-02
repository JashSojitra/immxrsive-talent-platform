import { isReviewRecord } from "@/components/home/featured-content";

export function canLaunchCleanup(role: string | null) {
  return role === "platform_super_admin";
}

export const cleanupLabels = {
  legacy: "Imported students",
  profile: "Account students",
  project: "Projects",
  company: "Partner companies",
  collaboration: "Partner collaborations",
  article: "Stories and updates",
  feature: "Featured contributions",
} as const;

export type CleanupKind = keyof typeof cleanupLabels;
export type CleanupCandidate = {
  key: string;
  kind: CleanupKind;
  title: string;
  status: string;
  createdAt: string | null;
  creator: string | null;
  linked: boolean;
  suggested: boolean;
  reason: string;
};
export type CleanupEffect = Pick<CleanupCandidate, "key" | "kind" | "title"> & { effect: string };
export type CleanupPreview = { token: string; effects: CleanupEffect[] };

const reviewName = /\b(demo|peer[\s-]*qa|team[\s-]*0?8|import[\s-]+test|test|sample|lorem|example)\b/i;
const week = 7 * 24 * 60 * 60 * 1000;

export function cleanupSuggestion(input: {
  student: boolean;
  linked: boolean;
  staffUI: boolean;
  createdAt: string | null;
  fixture: string | null;
  title: string;
}, now = Date.now()) {
  if (input.student && input.linked) return { suggested: false, reason: "Linked student account" };
  if (input.staffUI && input.createdAt && Date.parse(input.createdAt) >= now - week) {
    return { suggested: false, reason: "Created by staff in the last 7 days" };
  }
  if (input.fixture) return { suggested: true, reason: input.fixture };
  if (isReviewRecord(input.title)) return { suggested: true, reason: "Review fixture naming pattern" };
  const match = reviewName.exec(input.title);
  if (match) return { suggested: true, reason: `Name matches “${match[0]}”` };
  return { suggested: false, reason: "Manual review" };
}
