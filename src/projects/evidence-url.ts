export const DEMO_FIXTURE = "/fixtures/r3/working_demo.html";
export const FALLBACK_FIXTURE = "/fixtures/r3/fallback.svg";
// The only relative evidence paths are immutable, reviewed course fixtures.
export function safeEvidenceUrl(value: string): string | null {
  if ([DEMO_FIXTURE, FALLBACK_FIXTURE].includes(value)) return value;
  try {
    if (value.length > 2048 || /[\s\\]/.test(value)) return null;
    const url = new URL(value); const host = url.hostname.toLowerCase().replace(/\.+$/, "");
    if (url.protocol !== "https:" || url.username || url.password || url.port || !host.includes(".")
      || host.startsWith("[") || /^\d+(\.\d+)*$/.test(host)
      || /(^|\.)(localhost|local|internal|test|invalid)$/.test(host)) return null;
    return url.href;
  } catch { return null; }
}

// Public wildcard DNS services resolve arbitrary names to private or loopback addresses.
const WILDCARD_RESOLVERS = /(^|\.)(nip\.io|sslip\.io|localtest\.me|lvh\.me)$/;

/**
 * A demo may be framed when it is a public HTTPS page on any host other than this
 * application's own origin (the reviewed course fixture is the one exception).
 * The frame always gets an opaque origin unless the project is in the trusted tier.
 */
// "host." and "host" reach the same server, so origins are compared without trailing dots.
const siteKey = (url: URL) => `${url.protocol}//${url.hostname.toLowerCase().replace(/\.+$/, "")}:${url.port}`;
export function isApplicationOrigin(value: string, applicationOrigin: string): boolean {
  try { return siteKey(new URL(value, applicationOrigin)) === siteKey(new URL(applicationOrigin)); } catch { return false; }
}

export function mayEmbedDemo(value: string, applicationOrigin: string): boolean {
  const safe = safeEvidenceUrl(value); if (!safe) return false;
  if (safe === DEMO_FIXTURE) return true;
  if (safe === FALLBACK_FIXTURE) return false;
  try {
    const target = new URL(safe, applicationOrigin);
    if (isApplicationOrigin(target.href, applicationOrigin)) return target.pathname === DEMO_FIXTURE && !target.search && !target.hash && target.origin === new URL(applicationOrigin).origin;
    return !WILDCARD_RESOLVERS.test(target.hostname.replace(/\.+$/, ""));
  } catch { return false; }
}

/**
 * Trusted demos run with their own real origin. That is only safe for a page that can
 * never be same-origin with ImmXrsive, so relative paths and this origin are refused.
 */
export function mayTrustDemo(value: string, applicationOrigin: string): boolean {
  const safe = safeEvidenceUrl(value);
  if (!safe || safe.startsWith("/") || !mayEmbedDemo(safe, applicationOrigin)) return false;
  return !isApplicationOrigin(safe, applicationOrigin);
}

export type DemoTier = "standard" | "trusted";
// Standard: scripts only, opaque origin. Trusted: a staff-reviewed site keeps its own
// origin so storage, forms and popups work. Neither tier may navigate this page.
export const DEMO_SANDBOX: Record<DemoTier, string> = {
  standard: "allow-scripts",
  trusted: "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads",
};
const DENIED = "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; usb 'none'";
export const DEMO_ALLOW: Record<DemoTier, string> = {
  standard: `${DENIED}; fullscreen 'none'; xr-spatial-tracking 'none'`,
  trusted: `fullscreen; xr-spatial-tracking; ${DENIED}`,
};
/** Resolves the tier the browser will actually use; it never trusts this origin. */
export function demoTier(url: string, trusted: boolean, applicationOrigin: string): DemoTier {
  return trusted && mayTrustDemo(url, applicationOrigin) ? "trusted" : "standard";
}

export const DISPLAY_MODES = ["embed", "external", "video", "static"] as const;
export type DisplayMode = typeof DISPLAY_MODES[number];
/** Projects saved before display modes existed keep their previous behaviour. */
export function defaultDisplayMode(media: Array<{ kind?: string; type?: string }>): DisplayMode {
  const kinds = media.map(m => m.kind ?? m.type);
  return kinds.includes("playable") ? "embed" : kinds.includes("video") ? "video" : "static";
}
