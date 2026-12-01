# Production Final Release migrations evidence

The owner approved this schema-only operation on November 30, 2026 in Toronto, for PR #39 journal indexes 19–25. Database and backup times below are UTC on December 1, which is the evening of November 30 in Toronto. The procedure follows the [project demo embeds migration](production-project-demo-embeds-migration-2026-11-28.md) and the [project assignment verification procedure](production-project-assign-migration-2026-11-26.md).

## Identity and ledger

- The authenticated Supabase CLI 3.4.0 and the Management API confirmed project `immxrsive-talent-platform-prod` (`acnwbxqzkcdqgbohvpil`), status ACTIVE_HEALTHY, us-east-1. Every phase re-checked the project before connecting.
- Database sessions used a temporary Supabase CLI login role on the project-pinned port-5432 session pooler, switched to role `postgres` (database `postgres`, PostgreSQL 17.11). Inspection sessions were read-only. The CLI access token stayed in process memory and was never printed or stored.
- The live ledger had exactly **19** entries, matching the November 28 evidence. Each hash and timestamp matched the committed bytes on both `main` and the release candidate (`374bf0615dfc0aa3109fe38351e2382b713f9464`), including index 18, `20261128225046_project_demo_embeds` (`21ebfa21931c…`). None of the tables or columns added by indexes 19–25 existed.

## Backward compatibility with the deployed `main` code

- **Static review.** All seven migrations are additive: no drops, renames or type changes. Every new `NOT NULL` column has a default. The only constraint replaced (`partner_companies_status_check`) is widened to add `merged`.
- **Deployed code's own tests.** The current `main` code (`fbfb71f`, unchanged) passed its full suites against a database with all 26 migrations: 513 unit/frontend and 244 integration tests.
- **New `RESTRICT` foreign keys.** `featured_people` and `article_students` reference `student_profiles`, `media_assets` and `auth_users` with `ON DELETE RESTRICT`. The deployed code never deletes profiles or users. Its only media delete removes project-screenshot assets. `featured_people.media_id` is copied from `articles.featured_person_media_id`, which already has the same restrict rule. Production's backfill created no such rows (see below).
- **Deployed writes on the migrated copy.** On the restored production copy after migration, the deployed code's writes succeeded with their pre-migration column lists, and all were rolled back. They covered skills inserts, student and self-service profile publication changes, education and experience inserts, partner company status changes and demo-setting inserts.

## Backup and isolated restore

- Took a full custom-format logical backup at **00:31:40–00:31:55 UTC** with the pg_dump 17 client, as role `postgres`. Size **1,347,083 bytes**, SHA-256 `78ca10fa938267885fe1420827850467277d8e541063013f3cec708eb64d36d2`. Row counts and data fingerprints for all 54 `public` and `drizzle` tables were identical before and after the dump.
- The archive is encrypted with Windows DPAPI CurrentUser at `%LOCALAPPDATA%\Codex\Backups\immxrsive-prod-final-2026-11-30-acnwbxqz\database.dump.dpapi`, restricted to the operator and SYSTEM. Encrypted size 1,347,302 bytes, SHA-256 `0b28978d2f64747c50475a3763e7fd9392e62cbbe89f5ff18b8d4ee26eff9840`. Decryption was verified to give back the plaintext hash. The source fingerprints, the apply record and the independent verification are stored alongside it.
- A path error first wrote the plaintext archive beside the restricted folder (inheriting the `Backups` folder permissions). Within minutes it was moved inside, its permissions were reset to the restricted folder, it was encrypted, and the plaintext was deleted.
- Restored `public` and `drizzle` with `pg_restore --exit-on-error --no-owner` into a PostgreSQL 17 container with **networking disabled** and no published ports. The referenced roles `anon`, `authenticated`, `service_role` and `supabase_admin` were created as NOLOGIN. Completed at **00:35:21 UTC** in 1.5 seconds. All **54 tables (503 rows)** matched the source row counts and locale-independent data fingerprints. The container, its volume and the plaintext copy were then removed. The archive also contains the provider-managed schemas; the rehearsal proves application recovery, not a full managed-Supabase rebuild.

## Rehearsal

The production apply script was generated from the committed migration bytes (25,305 bytes, SHA-256 `09c60fe7e843c4f4a205c5b31dac44175868febd86a468042c5b7af556580a47`). It ran unchanged on the restored copy in 538 ms and committed with ledger 26. The production run refused to start unless the script's hash matched this rehearsed hash.

## Production apply

From **00:38:48 to 00:38:53 UTC**, applied journal indexes 19–25 in order, each followed by its Drizzle ledger row, in **one transaction**. The transaction held an advisory lock and an exclusive lock on the ledger, with `lock_timeout` 5 s and `statement_timeout` 120 s. An in-transaction precheck required the exact 19-entry ledger. An in-transaction postcheck required 26 entries, RLS on all new tables, zero policies, no PUBLIC, anon or authenticated table or column grants, and every constraint validated.

| Index | Migration | SHA-256 |
| --- | --- | --- |
| 19 | `20261129183922_profile_skills_background` | `21aaa328ac0426c3f2fdf5f7c6815406752c2b3ed10815d23fcdf2ec0f5d3288` |
| 20 | `20261129195824_student_story_books` | `ea890ee4e853ffc2eaeb301c84fa2118e5f1b1045c6084727a7b3979b30bf266` |
| 21 | `20261130000000_legacy_import` | `29ce7ee77840584d625cec086050e4a96129384b2de6683a26b7360d08d9e2b8` |
| 22 | `20261130010000_profile_claims` | `a47eb6a43f7d4f7df3fbef7dd2fb581b46377385f1f7dfe4863261dcb3d3ca38` |
| 23 | `20261130020000_profile_lifecycle` | `4dd6902e0f94f81adbdbf2680633063cbe8638e1dda34ff3188064610cc7d36b` |
| 24 | `20261130181057_demo_availability_diagnostics` | `19db4b0f329b1778d83e0d398ed5882da9b7fb0e54000bb0c3433fc3acfea870` |
| 25 | `20261130214157_merge_duplicates` | `79e7aa714f13f245b72f6f078f653b0b84f3c96db2ffd72fe1322d5aec4fba91` |

No content was inserted, updated or deleted outside the migrations. The only data the migrations themselves changed:

- Index 19 added the **24** standard skills in the migration (`skills` 24 → 48, `ON CONFLICT DO NOTHING`).
- Index 20 backfilled **0** featured people. The single production article has no featured person.
- Index 23 set `availability_state = 'active-talent'` on the **18** students and **3** self-service profiles that already publish availability options. No confirmation dates were set.

## Independent verification

At **00:39:21 UTC**, a fresh read-only `postgres` session confirmed:

- **26** journal entries, each matching the committed hash and timestamp.
- The six new tables (`featured_people`, `article_students`, `legacy_identity_map`, `legacy_student_import`, `profile_claims`, `operational_diagnostics`) have RLS enabled, zero policies, no PUBLIC, anon or authenticated table or column grants, and no effective anon or authenticated privileges. All are empty.
- **34** checked constraints, all validated: 14 foreign keys, 12 checks, 6 primary keys and 2 unique. There are 21 indexes, and the `availability_state` enum has `active-talent` and `showcase-only`.
- Across all **59** public tables: RLS on every table, 0 policies, 0 tables with anon or authenticated access, and 0 unvalidated constraints.

## Deployed site

At 00:38:20 (before) and 00:39:30 UTC (after), the current deployed code returned HTTP 200 for `/`, `/projects`, `/projects/P01`, `/showcase`, `/updates`, `/api/world/stories`, `/sitemap.xml`, `/student/sign-in`, `/api/v1/projects/P01`, `/updates/rss.xml`, `/partners`, `/talent`, `/api/v1/talent`, `/help/projects` and `/students/S01`. No merge or deployment was performed.

Visible effects:

- **Now, on the deployed code:** the 24 new standard skills appear in skill vocabularies.
- **After #39 deploys:** the 18 students and 3 profiles marked Active Talent have no confirmation date, so they show **Availability not recently confirmed** until reconfirmed. This is the intended F.14 behavior.

## Recovery

Recovery requires the same Windows DPAPI profile:

1. Decrypt to an ACL-restricted temporary file and verify the plaintext hash.
2. Create the empty `drizzle` schema and the referenced NOLOGIN roles.
3. Restore `public` and `drizzle` with `pg_restore --exit-on-error --no-owner`.

Restoring over production requires a separately approved recovery decision.
