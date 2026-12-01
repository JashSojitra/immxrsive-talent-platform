# Profile and Stories polish

Branch: `fix/profile-and-stories-polish`, based on origin/main 8746c68.

## Behavior

- Profile Capabilities and project technology editors share a keyboard combobox, selected chips, aliases and custom names. Profiles allow up to 20 skills. Custom names are trimmed, limited to 40 characters, validated on the server, and deduplicated by their normalized spelling. C, C# and C++ remain distinct.
- Custom skills use the existing vocabulary and associations, so public profiles and talent search include them. Staff can view usage, promote, rename or merge under `/admin/skills`; mutation permissions are checked on every request and actions enter the existing audit ledger. Merging preserves an association when a person already has both skills. Project labels are reconciled too.
- Education and experience support title/role, organisation, optional location, month/year dates, Present, and multiline descriptions. Legacy string payloads remain supported and unchanged. Public descriptions render consecutive `-` or Unicode bullet lines as semantic lists.
- Profile labels occupy a separate row above status and identity. Background has its heading above the content grid. Avatars have matching dimensions, circular clipping and cover fitting.
- Stories House exterior reads `/api/world/stories`, the shelf source, and takes the first two published entries in publication order. Drafts never enter that API. Empty/photo-less frames use the official XR mark. Filled mesh frames use the world story callback; matching links in Places support focus + Enter. Navigation uses the same same-origin destination validation as the shelf. Fetch failure retains the server-provided publication-filtered snapshot. Software-renderer and no-WebGL/list/shelf fallbacks remain available.

## Migration

**Production migration required:** `drizzle/20261129183922_profile_skills_background.sql`.

Apply it through the existing migration procedure before deploying the application. It adds `skills.is_standard`, seeds the requested standard vocabulary above the legacy display-order range, and adds five default-empty fields to each background table. Existing descriptions, skill IDs and associations stay intact. Reapplication is protected by the migration journal. No production migration or data write was performed while preparing this PR.

## Validation and screenshots

Release validation runs migrations, typecheck, lint, unit/frontend tests, integration tests, the production build, and Playwright against disposable PostgreSQL 17. Migration upgrade tests preserve historical skills, descriptions, projects and immutable ledger records. New tests cover normalization, keyboard controls, limits, custom persistence/discovery, staff authorization/audit, merge collisions, description rendering, frame data/empty slots, click callbacks and keyboard story navigation.

`tests/browser/profile-stories-polish.spec.ts` compares header screenshot baselines and checks geometry at 1280, 1440, 1920 and 390 pixels and asserts rendered avatar width equals height. Synthetic fixture screenshots at 1440 and 390 are in [screenshots/profile-and-stories-polish](screenshots/profile-and-stories-polish). No real person is used in these screenshots.

Header baselines are kept separately for Linux and Windows. Both use the same pixel tolerance and viewport/geometry assertions; font rendering differences between platforms do not weaken the layout checks. The keyboard acceptance journey derives its Tab budget from the live filter count.
