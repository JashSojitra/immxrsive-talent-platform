import { expect, test } from "vitest";
import { canonicalRedirect, LEGACY_HOST } from "@/lib/canonical-host";

const base = { method: "GET", host: LEGACY_HOST, pathname: "/showcase", search: "?a=1", fromHub: false, siteUrl: "https://xr.dilab.ca" };

test("the old vercel.app address forwards visitors to the platform's home", () => {
  expect(canonicalRedirect(base)).toBe("https://xr.dilab.ca/showcase?a=1");
});

test("hub-forwarded requests, previews, non-GET requests and unset SITE_URL are served normally", () => {
  expect(canonicalRedirect({ ...base, fromHub: true })).toBeNull();
  expect(canonicalRedirect({ ...base, host: "immxrsive-talent-platform-git-feat-x-jash.vercel.app" })).toBeNull();
  expect(canonicalRedirect({ ...base, host: "xr.dilab.ca" })).toBeNull();
  expect(canonicalRedirect({ ...base, method: "POST" })).toBeNull();
  expect(canonicalRedirect({ ...base, siteUrl: undefined })).toBeNull();
  expect(canonicalRedirect({ ...base, siteUrl: `https://${LEGACY_HOST}` })).toBeNull();
});
