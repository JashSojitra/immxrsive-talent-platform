/**
 * Optional redirect from an old address to the platform's home.
 * LEGACY_HOST names the old host (for example the previous Vercel address); without it nothing redirects.
 * Requests forwarded by the xr.dilab.ca hub carry `x-ncoe-hub` and are served normally; other hosts (previews,
 * the site itself, a test address) are never redirected.
 */
export function canonicalRedirect(input: { method: string; host: string; pathname: string; search: string; fromHub: boolean; siteUrl: string | undefined; legacyHost: string | undefined }) {
  const legacy = input.legacyHost?.trim().toLowerCase();
  if (!legacy || !input.siteUrl || input.fromHub || input.host.toLowerCase() !== legacy) return null;
  if (!["GET", "HEAD"].includes(input.method)) return null;
  const site = new URL(input.siteUrl);
  if (site.host === legacy) return null;
  return `${site.origin}${input.pathname}${input.search}`;
}
