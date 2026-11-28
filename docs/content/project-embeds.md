# Project embeds and the student project guide

Students can add a GitHub repository, a live demo URL and a display mode themselves, test
whether the demo can be shown inside ImmXrsive, and publish without staff help. Staff can do
the same on staff-managed projects and can enable a fuller player for reviewed demos.

## Production prerequisite (not yet applied)

Migration `20261128225046_project_demo_embeds.sql` adds two private tables with RLS enabled and all
anon/authenticated privileges revoked:

- `project_demo_settings`: the maintainer's display mode, plus the staff trust grant
  (`trusted_url`, `trusted_by`, `trusted_at`). A check constraint keeps the three trust
  columns all-set or all-null and requires an `https://` URL.
- `project_demo_trust_events`: an append-only audit log (`granted`, `revoked`,
  `auto_reset`) with actor, URL, reason and time. The project foreign key is
  `ON DELETE RESTRICT`, so history cannot vanish with a project.

The migration is schema-only and inserts no rows. It has **not** been applied to production;
that needs owner approval and the usual backup/verify procedure
([bootstrap](../production-admin-bootstrap-2026-11-17.md)). PRs #25 and #26 add their own
migrations; after they merge, this branch is rebased and its migration regenerated after
theirs so the journal stays linear.

## What changed

**Who can embed.** Any public HTTPS host can be embedded (Vercel, Netlify, GitHub Pages,
itch.io, …), not only GitHub Pages and one itch.io host. Still refused: non-HTTPS,
credentials, custom ports, IP literals, `localhost`/`.local`/`.internal`/`.test`/`.invalid`,
public wildcard DNS resolvers (`nip.io`, `sslip.io`, `localtest.me`, `lvh.me`), and every
ImmXrsive page (trailing-dot variants included). The reviewed course fixture is the one
same-origin exception and is always standard-tier.

**Two player tiers.**

| | Standard (default, every project) | Full player (staff-enabled, per exact URL) |
|---|---|---|
| `sandbox` | `allow-scripts` | `allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads` |
| Site origin | opaque (`null`) | the site's own origin |
| Storage, cookies, forms, popups, downloads | blocked | allowed |
| Fullscreen / WebXR inside the site | `'none'` | allowed |
| Camera, microphone, geolocation, payment, USB | `'none'` | `'none'` |
| Navigate the ImmXrsive page (`allow-top-navigation`) | never | never |
| ImmXrsive's own origin or the fixture | standard only | **never** (refused on grant, on read and in the browser) |

**Trust lifecycle.** Only `xr_admin` and `platform_super_admin` can grant or revoke, in
**Admin → Demo player access** (`/admin/demo-trust`), with a required reason. The grant is
pinned to the exact URL the staff member saw: the request carries `expectedUrl`, and a URL
changed in the meantime is a 409. When a student or staff save changes or removes the demo
URL, trust is cleared in the same transaction and an `auto_reset` event names who changed it.
Restoring the old URL does not restore trust. Curators can view and test but not change.
The list shows published student projects (drafts stay private to their maintainers) and
all non-archived staff-managed projects that have a live URL.

**Player.** Still click-to-load. A **Fullscreen** button makes the frame element fullscreen
from the parent page, so it works in both tiers without granting the site fullscreen. **Open
Externally** is always visible. On screens 650px wide or less it is offered first, with a
hint. The display mode decides what visitors see:

| Mode | Visitors see |
|---|---|
| Embedded | Play button (lazy iframe) + Open Externally |
| External | Open Externally as the primary action; no frame is ever created |
| Video | Video walkthrough opened first; live demo link still available |
| Static | Screenshots, description and links only |

Projects saved before this change keep their previous behaviour: Embedded if they have a
playable link, Video if they only have a video, Static otherwise.

**Editors.** The student editor now separates **03 / Source code** (GitHub repository URL),
**05 / Live demo** (Live demo URL + "How visitors see your demo") and **06 / More evidence**
(video and backup links). It warns in plain words when a GitHub repository page is pasted
as the live demo. Both editors and the staff trust page have **Test embed**: a server-side,
header-only check reports whether the page refuses framing (`X-Frame-Options`, CSP
`frame-ancestors`), is unreachable, or returns an error. If it can be embedded, the result
is shown in a live preview in the tier the project would use. Messages avoid technical
terms and always say what to do next.

**Guide.** `/help/projects` is a public, plain-language guide: repository, Vercel and GitHub
Pages deployment, finding the live URL, configuring and testing the demo, what to do when
embedding is blocked, screenshots and video, and preview/publish. It is linked from My
Projects, Add Project, the editor's source/demo/evidence/publish sections, the staff editor,
and the site footer (**Help & resources**, `/help`).

## Security considerations

- **No arbitrary code runs on ImmXrsive.** Repositories are metadata only; nothing is cloned,
  built or executed. Demos run in the visitor's browser, from their own host.
- **Same-origin is never granted to ImmXrsive.** `allow-scripts` + `allow-same-origin` on a
  same-origin page would let it escape the sandbox, so `mayTrustDemo` refuses relative paths,
  the fixture and the app origin (including `host.` variants) at grant time, at public read
  time and again in the browser using `window.location.origin`. A database row forced to an
  own-origin URL still renders standard (integration-tested).
- **Trust cannot be laundered.** A student cannot grant trust or reuse it on another URL:
  trust is keyed to the exact URL and auto-resets on change, with every grant, revoke and
  reset audited.
- **Permissions-Policy.** Project pages (`/projects/*`) now send `xr-spatial-tracking=*` so
  a trusted frame's `allow="xr-spatial-tracking"` can take effect. Every other route keeps
  `xr-spatial-tracking=()`, and every standard frame still sets `xr-spatial-tracking 'none'`.
  Camera, microphone, geolocation, payment and USB stay `()` on all routes. Without this
  change the header would silently block XR in trusted frames.
- **Embed check is not an open proxy.** It is POST-only, origin-checked, limited to verified
  students and staff, and rate-limited to 20 checks per account per 5 minutes (in-memory,
  per instance). It sends no cookies or credentials, reads response headers only (the body
  is never read), and times out after 6 seconds. Every DNS answer is checked **at connect
  time** against private, loopback, link-local, CGNAT, multicast, reserved and documentation
  ranges (IPv4 and IPv6, mapped addresses refused), so DNS rebinding cannot reach internal
  hosts. Each redirect hop (max 3) is re-validated.
- **Trust status is not leaked.** The embed check reports the trusted tier only to the
  project's maintainer and staff; anyone else gets "standard".
- **Unchanged:** click-to-load, `referrerpolicy="no-referrer"`, no `srcdoc`, ImmXrsive's
  own `frame-ancestors 'none'` and `X-Frame-Options: DENY` (now also on `/help`).
- **Residual risk of the full player:** a trusted site can use storage, open popups that
  escape the sandbox, and offer downloads. That is why it is staff-only, per URL, reasoned
  and audited. Staff should review the site first; the page tells them to.

## Real-project compatibility (November 28, 2026)

Tested with Playwright 1.63 against the live deployments from a throwaway local host page,
Chromium desktop (1366×860), Chromium mobile emulation (iPhone 13) and WebKit (iPhone 13).
Essential flows: SYNC *Launch demo → dispatch* and *Guard app* tabs; Canon DNA *Launch
studio → studio stages* and the homepage perspective buttons. Both deployments return no
`X-Frame-Options` or `frame-ancestors`.

### SYNC — https://project-sync-phi-ebon.vercel.app/

| Mode | Desktop | Mobile (Chromium + WebKit) | What failed and why |
|---|---|---|---|
| External launch | ✅ all flows | ✅ all flows | Nothing. One app-side CSS preload warning. |
| Embed — standard | ✅ all flows | ✅ all flows | 4–6 console errors per navigation: Next.js RSC fetches are cross-origin from origin `null` and the `rsc` header fails CORS preflight, so the app falls back to full page loads (works, slower). `localStorage`/`sessionStorage`/`indexedDB`/cookies throw `SecurityError`. In-app fullscreen disabled (the player's Fullscreen button works). |
| Embed — full player | ✅ all flows, 0 errors | ✅ all flows, 0 errors | Nothing. Storage works; in-app fullscreen enabled. Cookies are partitioned/blocked as third-party (not used by SYNC). |

Two dispatch map pins could not be clicked by automation in **every** mode, including
external launch: other elements overlap them. It is not an embedding issue.

### Canon DNA — https://canon-dna.vercel.app/

| Mode | Desktop | Mobile (Chromium + WebKit) | What failed and why |
|---|---|---|---|
| External launch | ✅ all flows, 0 errors | ✅ all flows, 0 errors | Nothing. |
| Embed — standard | ✅ all flows | ✅ all flows | Same as SYNC: RSC CORS fallback errors and storage `SecurityError`; the interactive buttons and studio stages all work. |
| Embed — full player | ✅ all flows, 0 errors | ✅ all flows, 0 errors | Nothing. Storage verified working in the end-to-end test. |

**Recommendation:** both work today in the standard player. For a clean, faster experience,
staff can enable the full player for each deployment URL. No change to either repository is
required; an optional framing-hardening patch is in
[project-embeds-own-apps.md](project-embeds-own-apps.md).

**Accessibility and fallback:** frames have descriptive titles; status text is `aria-live`.
Launch moves focus into the frame and Stop returns it to the launch button. The "may be
slow or blocked" message appears after 10 seconds. External launch, video, screenshots and
written evidence remain available at all times. On phones, external launch is offered
first; the guide page has no horizontal scrolling at 390px.

## Verification

All data was synthetic and local: a disposable Docker PostgreSQL 17 database
(`immxrsive_test_*`, loopback only, as enforced by `assertSafeTestDatabaseTarget`). No
development, staging or production database was used, and no real project record was created.

- Unit: URL policy and tiers, display-mode defaults, `frame-ancestors`/`X-Frame-Options`
  evaluation (16 header cases), public/private address classification, redirect
  re-validation, DNS-rebinding refusal.
- Frontend: tier attributes, own-origin/fixture never trusted, fullscreen success and
  fallback, external/video/static modes, phone ordering, Test embed outcomes, editor fields
  and repository warning.
- Integration: display mode persistence and legacy defaults; grant/revoke authorization (student,
  curator, unverified, admin); stale-URL conflict; audit events; auto-reset on student and
  admin saves; untrustable URLs; staff listing; embed-check authorization, tier disclosure,
  origin check and rate limit.
- Browser (`tests/browser/project-embeds.spec.ts`): a verified student test account follows
  the guide, catches a pasted repository URL, sees a refused Test embed, tests Canon DNA,
  creates, previews and publishes. A visitor plays it in the standard player and uses
  Fullscreen. A staff test account enables the full player (storage verified). The student
  changes the URL (auto-reset and history verified), and a phone sees external launch first.
