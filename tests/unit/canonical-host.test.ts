import { expect, test } from "vitest";
import { canonicalRedirect } from "@/lib/canonical-host";
import { siteUrl } from "@/lib/site-url";

const old = "old-platform.example.app";
const base = { method: "GET", host: old, pathname: "/showcase", search: "?a=1", fromHub: false, siteUrl: "https://xr.dilab.ca", legacyHost: old };

test("with LEGACY_HOST set, the old address forwards visitors to the platform's home", () => {
  expect(canonicalRedirect(base)).toBe("https://xr.dilab.ca/showcase?a=1");
  expect(canonicalRedirect({ ...base, host: old.toUpperCase() })).toBe("https://xr.dilab.ca/showcase?a=1");
});

test("without LEGACY_HOST nothing redirects", () => {
  expect(canonicalRedirect({ ...base, legacyHost: undefined })).toBeNull();
  expect(canonicalRedirect({ ...base, legacyHost: "  " })).toBeNull();
});

test("hub-forwarded requests, other hosts, non-GET requests and unset SITE_URL are served normally", () => {
  expect(canonicalRedirect({ ...base, fromHub: true })).toBeNull();
  expect(canonicalRedirect({ ...base, host: "immxrsive-talent-platform-git-feat-x-jash.vercel.app" })).toBeNull();
  expect(canonicalRedirect({ ...base, host: "xr.dilab.ca" })).toBeNull();
  expect(canonicalRedirect({ ...base, method: "POST" })).toBeNull();
  expect(canonicalRedirect({ ...base, siteUrl: undefined })).toBeNull();
  expect(canonicalRedirect({ ...base, siteUrl: `https://${old}` })).toBeNull();
});

test("SITE_URL is required and has no default", () => {
  expect(() => siteUrl({})).toThrow(/SITE_URL is not set/);
  expect(() => siteUrl({ SITE_URL: " " })).toThrow(/SITE_URL is not set/);
  expect(() => siteUrl({ SITE_URL: "ftp://x.example" })).toThrow(/https/);
  expect(siteUrl({ SITE_URL: "https://xr.dilab.ca/" })).toBe("https://xr.dilab.ca");
  expect(siteUrl({ SITE_URL: "http://localhost:3000" })).toBe("http://localhost:3000");
});
