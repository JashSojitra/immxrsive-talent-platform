import { describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { framingVerdict } from "@/projects/framing";
import { checkEmbed, isPublicAddress } from "@/projects/embed-check";

const app = "https://immxrsive-talent-platform.vercel.app";
describe("framing header evaluation", () => {
  test.each([
    [{}, true, null],
    [{ xFrameOptions: "DENY" }, false, "x-frame-options"],
    [{ xFrameOptions: "sameorigin" }, false, "x-frame-options"],
    [{ xFrameOptions: "ALLOW-FROM https://immxrsive-talent-platform.vercel.app" }, true, null],
    [{ contentSecurityPolicy: "frame-ancestors 'none'" }, false, "frame-ancestors"],
    [{ contentSecurityPolicy: "frame-ancestors 'self'" }, false, "frame-ancestors"],
    [{ contentSecurityPolicy: "default-src 'self'; frame-ancestors 'self' https://immxrsive-talent-platform.vercel.app" }, true, null],
    [{ contentSecurityPolicy: "frame-ancestors https://*.vercel.app" }, true, null],
    [{ contentSecurityPolicy: "frame-ancestors *.vercel.app" }, true, null],
    [{ contentSecurityPolicy: "frame-ancestors https:" }, true, null],
    [{ contentSecurityPolicy: "frame-ancestors *" }, true, null],
    [{ contentSecurityPolicy: "frame-ancestors https://other.example" }, false, "frame-ancestors"],
    [{ contentSecurityPolicy: "frame-ancestors https://immxrsive-talent-platform.vercel.app:8443" }, false, "frame-ancestors"],
    [{ contentSecurityPolicy: "frame-ancestors *, frame-ancestors 'none'" }, false, "frame-ancestors"],
    // CSP frame-ancestors supersedes X-Frame-Options in current browsers.
    [{ xFrameOptions: "DENY", contentSecurityPolicy: "frame-ancestors https://immxrsive-talent-platform.vercel.app" }, true, null],
    [{ contentSecurityPolicy: "default-src 'self'" }, true, null],
  ])("%j -> allowed %s", (headers, allowed, blockedBy) => {
    expect(framingVerdict(headers, app)).toEqual({ allowed, blockedBy });
  });
});

describe("header-only embed check", () => {
  test("public, private and reserved addresses", () => {
    for (const ip of ["76.76.21.21", "140.82.112.3", "2606:4700::6810:84e5"]) expect(isPublicAddress(ip)).toBe(true);
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "not-an-ip"]) expect(isPublicAddress(ip)).toBe(false);
  });
  test("reports embeddable, refused and errors without fetching unsafe targets", async () => {
    const fetchHead = vi.fn(async (url: URL) => url.pathname === "/blocked" ? { status: 200, xFrameOptions: "DENY" } : url.pathname === "/missing" ? { status: 404 } : { status: 200 });
    await expect(checkEmbed("https://demo.vercel.app/", app, { fetchHead })).resolves.toMatchObject({ outcome: "embeddable" });
    await expect(checkEmbed("https://demo.vercel.app/blocked", app, { fetchHead })).resolves.toMatchObject({ outcome: "refused", blockedBy: "x-frame-options" });
    await expect(checkEmbed("https://demo.vercel.app/missing", app, { fetchHead })).resolves.toMatchObject({ outcome: "error", problem: "http-error", status: 404 });
    fetchHead.mockClear();
    for (const [url, problem] of [["https://127.0.0.1/", "not-public"], ["http://demo.vercel.app/", "invalid-url"], [`${app}/projects/x`, "own-site"], ["https://a.nip.io/", "not-public"]] as const)
      await expect(checkEmbed(url, app, { fetchHead })).resolves.toMatchObject({ outcome: "error", problem });
    expect(fetchHead).not.toHaveBeenCalled();
  });
  test("re-validates every redirect hop and caps redirects", async () => {
    const toPrivate = vi.fn(async () => ({ status: 302, location: "https://localhost/admin" }));
    await expect(checkEmbed("https://demo.vercel.app/", app, { fetchHead: toPrivate })).resolves.toMatchObject({ outcome: "error", problem: "not-public" });
    expect(toPrivate).toHaveBeenCalledTimes(1);
    const loop = vi.fn(async (url: URL) => ({ status: 301, location: `${url.href}x` }));
    await expect(checkEmbed("https://demo.vercel.app/", app, { fetchHead: loop })).resolves.toMatchObject({ outcome: "error", problem: "too-many-redirects" });
    expect(loop).toHaveBeenCalledTimes(4);
    const rebind = vi.fn(async () => { throw Object.assign(new Error("Address is not public"), { code: "EPRIVATE" }); });
    await expect(checkEmbed("https://rebind.example.com/", app, { fetchHead: rebind })).resolves.toMatchObject({ outcome: "error", problem: "not-public" });
  });
});
