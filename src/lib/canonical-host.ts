/** The production Vercel address that served the platform before it moved to its own domain. */
export const LEGACY_HOST = "immxrsive-talent-platform.vercel.app";

/**
 * Where a request to the old production address should go once SITE_URL names the platform's real home.
 * Requests forwarded by the xr.dilab.ca hub carry `x-ncoe-hub` and are served normally; previews keep working.
 */
export function canonicalRedirect(input: { method: string; host: string; pathname: string; search: string; fromHub: boolean; siteUrl: string | undefined }) {
  if (!input.siteUrl || input.fromHub || input.host !== LEGACY_HOST) return null;
  if (!["GET", "HEAD"].includes(input.method)) return null;
  const site = new URL(input.siteUrl);
  if (site.host === LEGACY_HOST) return null;
  return `${site.origin}${input.pathname}${input.search}`;
}
