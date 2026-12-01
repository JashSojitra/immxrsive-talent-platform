// Read-only demo projection used by public pages. Kept free of server-only so the
// public query layer stays importable from tests and scripts, like screenshot-queries.
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { projectDemoSettings } from "@/db/schema";
import { publicContactSafeUrl } from "@/lib/public-contact";
import type { DemoAvailabilitySettings } from "./demo-availability";
import { defaultDisplayMode, mayTrustDemo, safeEvidenceUrl, type DisplayMode } from "./evidence-url";

type Reader = Pick<Database, "select">;

/** Staff-facing trust needs the deployed origin; without it, nothing can be trusted. */
export function applicationOrigin(fallback?: string): string | null {
  const configured = process.env.BETTER_AUTH_URL ?? fallback;
  try { return configured ? new URL(configured).origin : null; } catch { return null; }
}

export type DemoPresentation = { displayMode: DisplayMode; trusted: boolean } & Partial<DemoAvailabilitySettings>;
/** Public projection. `trusted` is true only while the reviewed URL is still the demo URL. */
export async function queryDemoPresentation(db: Reader, projectId: string, media: Array<{ type: string; url: string }>): Promise<DemoPresentation> {
  const [settings] = await db.select().from(projectDemoSettings).where(eq(projectDemoSettings.projectId, projectId)).limit(1);
  const playable = media.find(m => m.type === "playable")?.url;
  const origin = applicationOrigin();
  const availability = settings?.availability ?? "available";
  const replacement = availability === "replaced" ? safeEvidenceUrl(settings?.replacementUrl ?? "") : null;
  return {
    availability,
    replacementUrl: replacement && publicContactSafeUrl(replacement) && !media.some(item => item.type === "playable" && safeEvidenceUrl(item.url) === replacement) ? replacement : null,
    displayMode: settings?.displayMode ?? defaultDisplayMode(media),
    trusted: Boolean(availability === "available" && settings?.trustedUrl && playable === settings.trustedUrl && origin && mayTrustDemo(playable, origin)),
  };
}
export async function isDemoTrusted(db: Reader, projectId: string, url: string): Promise<boolean> {
  const [settings] = await db.select({ trustedUrl: projectDemoSettings.trustedUrl }).from(projectDemoSettings).where(eq(projectDemoSettings.projectId, projectId)).limit(1);
  return Boolean(settings?.trustedUrl && settings.trustedUrl === url);
}

export async function queryDemoAvailability(db: Reader, projectId: string): Promise<DemoAvailabilitySettings> {
  const [settings] = await db.select({
    availability: projectDemoSettings.availability,
    replacementUrl: projectDemoSettings.replacementUrl,
  }).from(projectDemoSettings).where(eq(projectDemoSettings.projectId, projectId)).limit(1);
  return settings ?? { availability: "available", replacementUrl: null };
}
