# Legacy import

Use a disposable local database with the Drizzle migrations through
`20261130000000_legacy_import` applied. Set `DATABASE_URL` to that database.

```sh
npm run import:legacy -- data/fixtures/final/legacy_export.json --dry-run
npm run import:legacy -- data/fixtures/final/legacy_export.json
```

In the staff portal, sign in as an XR administrator or platform super administrator,
open **Legacy import** at `/admin/imports/legacy`, choose the export, and select
**Dry run**. Review the counts and findings before selecting **Import**. Both
entry points return the same report format.

The `validation` section for the course fixture should match
`data/fixtures/final/legacy_expected_results.json`. Expect 6 students, 3 projects,
3 companies, and 4 collaborations in the source. LS04 and LS01 remain separate.
LP02 is imported without a contributor link to the missing LS99. The
reconciliation list identifies LS02, LS05, and LS06 as unclaimed in the source.
Historical claim markers carry no local ownership. Published student and alumni
profiles are ownerless on import, and retired records stay outside public results.
Legacy email and availability confirmation dates are stored in private metadata.

Each record has one write outcome (created, updated, or skipped). Conflict counts
are additional review flags and may overlap with any of those outcomes. An
identical re-import should report only skips and the same validation findings.
Exports should include both ends of each relationship. Missing contributor or
project references are reported and omitted, and a collaboration with no
resolvable company is skipped.
