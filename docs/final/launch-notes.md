# Final release launch notes

The release candidate retains Release 1–4 discovery, inquiries, student portfolios, shared project evidence and staff verification. It adds Updates and Stories, the World showcase, project help, staff demo trust, repeatable legacy import, reviewed ownership claims and recovery, and portfolio availability and retirement. Alumni retain their verified affiliation. Availability older than 365 days requires reconfirmation before a portfolio is presented as actively seeking.

The candidate includes staff **Merge duplicates** (`/admin/merge-duplicates`; `POST /api/admin/merge-duplicates` previews, then merges with the preview revision), with 308 redirects from merged public student and partner URLs, and staff maintainer reassignment (`/admin/maintainer-recovery`; `POST /api/admin/maintainer-recovery` with projectId, version, targetUserId and reason). The scale fixture uses the legacy importer. The candidate paginates `/talent` and `/projects` and limits listing media to thumbnails or placeholders. Staff **Diagnostics** (`/admin/diagnostics`) provides non-public failure context. Demo build states cover available, unavailable, archived and replaced. Keyboard-only and response-privacy regressions are covered by the automated browser suite.

The fixture has a duplicate student candidate that requires review, one broken contributor reference that requires source reconciliation, and three explicitly unclaimed profiles. Previously recorded claim flags convey no local ownership. The supplied legacy, scale and demo fixture data is present for grading and will be removed from public use afterwards. See the [migration report](migration-report.md) and [post-grading procedure](operational-note.md#post-grading-fixture-retirement).

Launch assumes the deployed commit matches the assessed tag, database migrations have been verified, reviewer roles are ready, and the OAuth, email and demo services are configured. External builds can fail or be incompatible with the visitor's browser or device. The parent page offers exit and fallback evidence, and cross-origin runtime failures can remain opaque. Final production migration output, fixture scale measurements, authenticated regression results, and commit/tag verification are pending. These are required to judge whether the candidate is ready to replace the existing site.

## Known issues

These items are open in the release candidate. Each matches a **partial** or **pending** row in the [requirements matrix](requirements-matrix.md).

- **F.23 secret handling (partial).** Configuration, scoped OAuth and the built client bundle have been checked, but no full git-history secret scan has been run.
- **F.26 accessible public content (partial).** Field errors are linked to their inputs and brand contrast is tested, but no automated accessibility audit covers every profile presentation preset.
- **F.39 full regression (partial).** The automated suite passes on the candidate. The manual [team regression checklist](regression-checklist.md) has not been completed and signed off.
- **F.41 assessed version (pending).** The `FINAL-submission` tag and the commit SHA in `release_submission.md` are recorded only after the approved production migration and deployment.
- **Production migration evidence (pending).** The production run section of the [migration report](migration-report.md) is filled in after the approved migration.
- **Legacy fixture findings (expected).** LS04 is a duplicate candidate of LS01 and needs a staff decision. LP02's contributor LS99 does not exist, so that credit is omitted until the source is reconciled. LS02, LS05 and LS06 stay unclaimed.
- **External demos.** Third-party builds can fail or be incompatible with the visitor's browser or device. Failures inside a cross-origin runtime cannot be detected by the parent page.
- **Row-level security declaration (existing).** Twenty-two tables hardened by `drizzle/0007_harden_data_api.sql` have RLS enabled in the database but not declared with `.enableRLS()` in `src/db/schema.ts`. This is harmless at runtime, but `drizzle-kit push` would report it as a difference. It predates the Final Release.
