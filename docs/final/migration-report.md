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

Pending approval. After the approved production migration, record the candidate commit, UTC run time, dry-run and apply output, identical re-run output, and staff reconciliation decisions. Include sanitized read-back evidence for contributor links, collaboration visibility and claim state.
