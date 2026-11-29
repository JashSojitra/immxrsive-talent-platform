import { DEFAULT_AUTH_CALLBACK_PATH, GITHUB_PROVIDER_ID } from "@/auth/config";

// Starts GitHub sign-in with a plain same-origin navigation. Privacy blockers such as
// Brave Shields block client fetches to ".../sign-in/social", so the browser never calls
// that endpoint; the server calls Better Auth directly and forwards its response.
export const GITHUB_START_PATH = "/auth/github/start";
export const DEFAULT_ERROR_CALLBACK_PATH = "/student/sign-in?error=oauth";

/** Accepts only a same-origin relative path; anything else (absolute, protocol-relative, backslash tricks) is rejected. */
export function sameOriginPath(value: string | null | undefined): string | null {
  if (!value || value.length > 2048 || !value.startsWith("/") || value.startsWith("//")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const base = "https://immxrsive.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return null; }
}

export function githubStartHref(callbackURL: string, errorCallbackURL = DEFAULT_ERROR_CALLBACK_PATH) {
  return `${GITHUB_START_PATH}?${new URLSearchParams({ callbackURL, errorCallbackURL })}`;
}

type Handler = (request: Request) => Promise<Response>;
const noStore = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function startGitHubSignIn(request: Request, deps: { configured: boolean; handler: () => Handler; origin: string }): Promise<Response> {
  if (!deps.configured) return Response.json({ error: { code: "AUTH_NOT_CONFIGURED", message: "Authentication is unavailable." } }, { status: 503, headers: noStore });
  // Only a navigation from this site (or typed into the address bar) may start sign-in.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return Response.json({ error: { code: "INVALID_ORIGIN", message: "Start sign-in from this site." } }, { status: 403, headers: noStore });
  const params = new URL(request.url).searchParams;
  const rawCallback = params.get("callbackURL"); const rawError = params.get("errorCallbackURL");
  const callbackURL = rawCallback === null ? DEFAULT_AUTH_CALLBACK_PATH : sameOriginPath(rawCallback);
  const errorCallbackURL = rawError === null ? DEFAULT_ERROR_CALLBACK_PATH : sameOriginPath(rawError);
  if (!callbackURL || !errorCallbackURL) return Response.json({ error: { code: "INVALID_CALLBACK", message: "Sign-in can only return to a page on this site." } }, { status: 400, headers: noStore });
  // Better Auth still performs its own origin/trusted-callback checks and creates state + PKCE.
  // Client IP headers are forwarded so its per-IP sign-in rate limit is not one shared bucket.
  const headers = new Headers({ "Content-Type": "application/json", Origin: deps.origin, Cookie: request.headers.get("cookie") ?? "" });
  for (const name of ["x-forwarded-for", "x-real-ip", "user-agent"]) { const value = request.headers.get(name); if (value) headers.set(name, value); }
  const response = await deps.handler()(new Request(`${deps.origin}/api/auth/sign-in/social`, {
    method: "POST",
    headers,
    body: JSON.stringify({ provider: GITHUB_PROVIDER_ID, callbackURL, errorCallbackURL, disableRedirect: true }),
  }));
  const body = await response.json().catch(() => null) as { url?: string } | null;
  let target: URL | null = null;
  try { target = body?.url ? new URL(body.url) : null; } catch { target = null; }
  if (!response.ok || !target || target.protocol !== "https:" || target.hostname !== "github.com") {
    return new Response(null, { status: 302, headers: { ...noStore, Location: `${deps.origin}${errorCallbackURL}` } });
  }
  const redirect = new Headers({ ...noStore, Location: target.href });
  for (const cookie of response.headers.getSetCookie()) redirect.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers: redirect });
}
