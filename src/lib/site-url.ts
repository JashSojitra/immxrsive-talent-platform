/**
 * The platform's public address (SITE_URL), used for links in metadata, the sitemap, RSS and robots.txt.
 * Required: there is no default, so a new host never silently links back to an old one.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const value = env.SITE_URL?.trim();
  if (!value) throw new Error("SITE_URL is not set. Set it to the platform's public address, for example https://xr.dilab.ca (see docs/hosting.md).");
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("SITE_URL must start with https:// or http://.");
  return url.origin + url.pathname.replace(/\/$/, "");
}
