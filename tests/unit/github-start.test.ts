import { describe, expect, test, vi } from "vitest";
import { githubStartHref, sameOriginPath, startGitHubSignIn } from "@/auth/github-start";

const origin = "https://immxrsive.example";
const start = (query: string, headers: Record<string, string> = {}, handler = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ url: "https://github.com/login/oauth/authorize?state=abc", redirect: false }, { headers: [["Set-Cookie", "immxrsive.state=s1; Path=/; HttpOnly; Secure; SameSite=Lax"], ["Set-Cookie", "immxrsive.pk=p1; Path=/; HttpOnly"]] }))) =>
  ({ handler, response: startGitHubSignIn(new Request(`${origin}/auth/github/start${query}`, { headers }), { configured: true, handler: () => handler, origin }) });

describe("GitHub sign-in start", () => {
  test("callback validation accepts same-origin relative paths only", () => {
    for (const ok of ["/student/dashboard", "/admin/projects?status=draft", "/student/sign-in?error=oauth", "/a#b"]) expect(sameOriginPath(ok)).toBe(ok);
    for (const bad of ["https://evil.example/", "//evil.example/x", "/\\evil.example", "\\\\evil.example", "javascript:alert(1)", "evil.example", "/%0d%0aSet-Cookie:x", "", null, "http:/evil.example", "/\u0000x", `/${"a".repeat(2048)}`]) {
      const result = sameOriginPath(bad as string);
      if (result !== null) expect(new URL(result, origin).origin).toBe(origin); else expect(result).toBeNull();
    }
    for (const bad of ["https://evil.example/", "//evil.example/x", "/\\evil.example", "javascript:alert(1)", "evil.example"]) expect(sameOriginPath(bad)).toBeNull();
    expect(githubStartHref("/student/dashboard")).toBe("/auth/github/start?callbackURL=%2Fstudent%2Fdashboard&errorCallbackURL=%2Fstudent%2Fsign-in%3Ferror%3Doauth");
  });

  test("rejects external callback and error URLs without contacting the provider", async () => {
    for (const query of ["?callbackURL=https%3A%2F%2Fevil.example%2F", "?callbackURL=%2F%2Fevil.example", "?callbackURL=%2Fok&errorCallbackURL=https%3A%2F%2Fevil.example"]) {
      const { handler, response } = start(query);
      expect((await response).status).toBe(400);
      expect(handler).not.toHaveBeenCalled();
    }
  });

  test("refuses cross-site navigations but allows same-origin and typed navigations", async () => {
    expect((await start("?callbackURL=%2Fstudent%2Fdashboard", { "sec-fetch-site": "cross-site" }).response).status).toBe(403);
    expect((await start("?callbackURL=%2Fstudent%2Fdashboard", { "sec-fetch-site": "same-site" }).response).status).toBe(403);
    for (const site of ["same-origin", "none"]) expect((await start("?callbackURL=%2Fstudent%2Fdashboard", { "sec-fetch-site": site }).response).status).toBe(302);
  });

  test("starts sign-in server-side, forwards every Set-Cookie and redirects to GitHub", async () => {
    const { handler, response } = start("?callbackURL=%2Fadmin&errorCallbackURL=%2Fadmin%2Fsign-in%3Ferror%3Doauth", { cookie: "existing=1", "sec-fetch-site": "same-origin", "x-forwarded-for": "203.0.113.7", "user-agent": "Brave" });
    const res = await response;
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://github.com/login/oauth/authorize?state=abc");
    expect(res.headers.getSetCookie()).toEqual(["immxrsive.state=s1; Path=/; HttpOnly; Secure; SameSite=Lax", "immxrsive.pk=p1; Path=/; HttpOnly"]);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const forwarded = handler.mock.calls[0][0];
    expect(forwarded.method).toBe("POST");
    expect(forwarded.url).toBe(`${origin}/api/auth/sign-in/social`);
    expect(forwarded.headers.get("origin")).toBe(origin);
    // Per-client rate limiting keeps working because the client IP is forwarded.
    expect(forwarded.headers.get("x-forwarded-for")).toBe("203.0.113.7");
    expect(forwarded.headers.get("cookie")).toBe("existing=1");
    expect(await forwarded.json()).toEqual({ provider: "github", callbackURL: "/admin", errorCallbackURL: "/admin/sign-in?error=oauth", disableRedirect: true });
  });

  test("a provider failure or non-GitHub target returns to the error page", async () => {
    for (const handler of [vi.fn(async () => Response.json({ error: "x" }, { status: 400 })), vi.fn(async () => Response.json({ url: "https://evil.example/" }))]) {
      const res = await start("?callbackURL=%2Fstudent%2Fdashboard", {}, handler).response;
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(`${origin}/student/sign-in?error=oauth`);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  });

  test("is unavailable when GitHub is not configured", async () => {
    const res = await startGitHubSignIn(new Request(`${origin}/auth/github/start`), { configured: false, handler: () => vi.fn(), origin });
    expect(res.status).toBe(503);
  });
});
