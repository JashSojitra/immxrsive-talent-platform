# SYNC and Canon DNA: embedding notes and optional patches

Both apps are owned by the platform author and were tested read-only against their live
deployments on November 28, 2026. **Neither repository needs a change to embed in ImmXrsive.**
Nothing was pushed to either repository.

| | SYNC | Canon DNA |
|---|---|---|
| Repository | https://github.com/JashSojitra/project-sync | https://github.com/JashSojitra/canon-dna |
| Deployment | https://project-sync-phi-ebon.vercel.app/ | https://canon-dna.vercel.app/ |
| `X-Frame-Options` | not sent | not sent |
| CSP `frame-ancestors` | not sent | not sent |
| Framework | Next.js 16 (Turbopack, `cacheComponents`, `partialPrefetching`) | Next.js 16 (Turbopack) |
| Static assets send `Access-Control-Allow-Origin: *` | yes (Vercel default) | yes (Vercel default) |

## Why the standard player logs errors for both apps

In the standard player the frame has an opaque origin (`null`). Next.js client navigation
fetches `?_rsc=` payloads with a custom `rsc` request header. From origin `null` that is a
cross-origin request, Vercel's preflight does not allow the header, and Next.js logs
`Failed to fetch RSC payload … Falling back to browser navigation`. The app then performs a
normal full-page navigation, so **every tested flow still works**, only slower and with
console noise. Browser storage (`localStorage`, `sessionStorage`, `indexedDB`, cookies) also
throws `SecurityError`; neither app relies on it for the tested flows.

The clean fix is on the ImmXrsive side: a staff member enables the **full player** for the
exact deployment URL in **Admin → Demo player access**. With the full player both apps ran
with zero console errors on desktop Chromium and iPhone WebKit.

Do **not** add permissive CORS headers to the apps' page/RSC routes just to quiet the standard
player. That would widen who can read those responses for no user-visible gain.

## Optional hardening patch (recommended, not required)

Today any website can frame either app. To allow only ImmXrsive (and the app itself), add a
`frame-ancestors` policy. Keep `'self'` so the apps can still frame their own pages.

> If you later test from a preview deployment or `localhost`, its origin is not in this list,
> so **Test embed** there will report "refuses to be shown". Add those origins temporarily
> if you need them.

### SYNC — `next.config.ts`

```diff
 import type { NextConfig } from "next";

 const nextConfig: NextConfig = {
   // Keep the demo screen clean; the dev indicator overlaps the operations rail.
   devIndicators: false,
   cacheComponents: true,
   partialPrefetching: true,
+  async headers() {
+    return [{
+      source: "/:path*",
+      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https://immxrsive-talent-platform.vercel.app" }],
+    }];
+  },
   turbopack: {
     rules: {
       "*.css": {
```

### Canon DNA — `next.config.ts`

```diff
 import type { NextConfig } from "next";

 const config: NextConfig = {
   agentRules: false,
+  async headers() {
+    return [{
+      source: "/:path*",
+      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https://immxrsive-talent-platform.vercel.app" }],
+    }];
+  },
 };

 export default config;
```

After deploying either change, confirm with:

```sh
curl -sI https://canon-dna.vercel.app/ | grep -i content-security-policy
```

then run **Test embed** on the ImmXrsive project editor. It should still say "It can be embedded."
Do not add `X-Frame-Options`: `DENY`/`SAMEORIGIN` would block ImmXrsive.
