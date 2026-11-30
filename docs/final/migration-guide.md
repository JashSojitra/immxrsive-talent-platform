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
