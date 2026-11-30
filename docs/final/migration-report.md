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

## Production run

TODO. Record the candidate commit, UTC run time, dry-run and apply output, identical re-run output, and staff reconciliation decisions. Include sanitized read-back evidence for contributor links, collaboration visibility and claim state.
