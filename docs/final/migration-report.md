# Legacy fixture migration report

Expected validation for [legacy_export.json](../../data/fixtures/final/legacy_export.json), from the supplied [legacy_expected_results.json](../../data/fixtures/final/legacy_expected_results.json).

| Finding | Expected result |
| --- | --- |
| Source counts | 6 students, 3 projects, 3 companies, 4 collaborations |
| Duplicate candidate | LS04 may duplicate LS01 because they share an email. Keep both until staff resolve the case. |
| Broken reference | LP02 references missing student LS99. Preserve LP02 and omit the unresolved contributor relationship. |
| Unclaimed profiles in the source reconciliation list | LS02, LS05, LS06. Historic claim markers confer no local ownership. |
| Shared history | Preserve project contributor relationships and private collaboration visibility. |
| Identical re-import | Retain stable internal IDs and create zero additional records. |

## Candidate verification (disposable database)

- A fresh PostgreSQL 17 database migrates from zero through all 26 journal entries (`npm run db:migrate:test`). `drizzle-kit check` and `drizzle-kit generate` report a consistent, change-free journal.
- Introspecting the migrated database (`drizzle-kit pull`) matches the final snapshot for every table, column, type, nullability, default, index, check constraint and enum. The only differences are identifier names that PostgreSQL truncates to 63 characters, and RLS on the tables hardened by `0007` that the schema doesn't declare (see launch notes).
- `tests/integration/legacy-import.test.ts` imports `legacy_export.json` and asserts the report equals `legacy_expected_results.json`, then checks an identical re-run and an edited re-run.
- `tests/integration/admin-migration.test.ts` upgrades populated databases from journal prefixes 12, 13 and 20 and asserts historical rows and ledger entries are preserved.

## Production run

- Deployed application: PR #39 merge commit `a7e2cadc092c2df076196723e7a4a55dd8de434a`, merged at **2026-12-01 01:31:07 UTC** (**November 30, 2026, 20:31:07 EST**, Toronto). The owner confirmed it is live.
- Production schema migrations ran at **2026-12-01 00:38:48–00:38:53 UTC** (**November 30, 19:38:48–19:38:53 EST**). Independent read-only verification at 00:39:21 UTC confirmed all **26** journal entries and the RLS, grant and constraint checks. See [production migration evidence](../production-final-release-migrations-2026-11-30.md).
- The owner ran the legacy import through the staff page, `/admin/imports/legacy`, after deployment, and reported success on **November 30, 2026**. The exact import start/end times were not captured; this report was prepared after that confirmation at **2026-12-01 01:40 UTC** (**November 30, 20:40 EST**).
- Live observations reported by the owner: the talent count increased **22 → 27**, and `/students/LS02` redirects to `/students/6931d24f-152d-41d7-b505-1376b2306a4a`.
- Live reconciliation findings: **LS04 may duplicate LS01**; retain both pending a staff decision. **LP02 → LS99** is unresolved, so the contributor relationship is omitted. **LS02, LS05 and LS06** remain unclaimed; historical claim markers do not grant local ownership.
- **Production re-import counts remain unverified.** The requested CLI command, `npm run import:legacy -- data/fixtures/final/legacy_export.json --dry-run`, calls `assertSafeMigrationTarget`, which explicitly rejects the protected production project before opening a connection. The guard has not been bypassed. Obtain the staff page's read-only **Dry run** report before finalizing this evidence: each entity must have zero created and zero updated records, with existing records skipped. Candidate integration tests establish idempotency in a disposable database, but do not establish production re-import counts.
