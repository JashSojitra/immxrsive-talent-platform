# Legacy migration guide

Rehearse with a disposable database and the candidate's Drizzle migrations applied through legacy import, profile claims, and profile lifecycle. Use Node 22.12 or later and the installed project dependencies. Set `DATABASE_URL` to the rehearsal database and, if set, point `DATABASE_MIGRATION_URL` at the same logical database. The CLI has a guard against the protected production Supabase project.

```sh
npm run import:legacy -- data/fixtures/final/legacy_export.json --dry-run
npm run import:legacy -- data/fixtures/final/legacy_export.json
npm run import:legacy -- data/fixtures/final/legacy_export.json
```

In the deployed environment, an authorized XR administrator or platform super administrator opens **Legacy import** at `/admin/imports/legacy`, selects the JSON export and chooses **Dry run**. Compare the preview with the [migration report](migration-report.md). After approval for the selected environment, choose **Import**, save the report, and repeat with the same file to verify identity continuity.

Both entry points show the same report. Validation includes source counts, possible duplicate students, broken contributor references, and the source's unclaimed profile list. Per-entity counts show created, updated, skipped and conflict totals. A conflict is a review flag that can accompany a write outcome. Issue codes identify other malformed or unresolved data. Dry-run counts describe proposed writes.

An identical re-run should report skips and repeat validation findings while retaining internal IDs. Review duplicate candidates before merging. The importer keeps shared projects as single records and retains the valid contributor links and collaboration visibility. Missing relationships are reported and omitted, and a collaboration with no resolvable company is skipped. Historical claim flags confer no ownership. Keep private source data and operator reports in approved storage.

## Production database migrations

Apply migrations with the normal runner (`npm run db:migrate` against the approved target), which applies every journal entry newer than the latest row in `drizzle.__drizzle_migrations`, in journal order. The Final Release candidate adds these migrations after `20261128225046_project_demo_embeds` (journal index 18):

| Index | Migration | Source | Change |
| --- | --- | --- | --- |
| 19 | `20261129183922_profile_skills_background` | PR #29 | Custom skills vocabulary and structured education/experience fields |
| 20 | `20261129195824_student_story_books` | PR #29 | Featured people, article tags and story snapshots, with backfill of existing stories |
| 21 | `20261130000000_legacy_import` | Final A1 | `legacy_identity_map`, `legacy_student_import` (RLS, no API grants) |
| 22 | `20261130010000_profile_claims` | Final A2 | `profile_claims` and imported-profile ownership (RLS, no API grants) |
| 23 | `20261130020000_profile_lifecycle` | Final B | Availability state, last-confirmed date and retirement columns, with backfill |
| 24 | `20261130181057_demo_availability_diagnostics` | Final E | Demo build state and `operational_diagnostics` (RLS, no API grants) |
| 25 | `20261130214157_merge_duplicates` | Final C | `merged_into_id` on students and partner companies, and merge constraints |

Before applying, read the production ledger. The last recorded production evidence (R4 closeout, 2026-11-18) shows 14 applied migrations (indexes 0–13). If indexes 14–18 from `main` are not in the ledger yet, the runner applies them first, in order. Ledger rows record each migration's SQL hash and `created_at` (the journal `when`), not its file name, so the renamed index-19/20 files apply unchanged. All seven migrations are additive. Existing rows are backfilled, not rewritten.


Indexes 19–25 were applied to production on December 1, 2026 (UTC). See the [production evidence](../production-final-release-migrations-2026-11-30.md). The production ledger now has 26 entries.
