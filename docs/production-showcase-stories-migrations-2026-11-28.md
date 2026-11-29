# Production showcase and student stories migration evidence

The owner approved this schema-only operation on November 28, 2026. Times below are UTC.

- Independently confirmed the Supabase project `immxrsive-talent-platform-prod` (`acnwbxqzkcdqgbohvpil`), status ACTIVE_HEALTHY. The project-pinned port-5432 migration connection confirmed database and effective role `postgres`, PostgreSQL 17.11. Verified all 16 existing Drizzle hashes and timestamps against committed Git bytes. The migrations through #22 were already applied.
- Took a full custom-format logical backup at **22:18:53**. Size **589,624 bytes**, SHA-256 `89500f6629b4c8d1d62c3d4d27e9462550f536bbf4cb3f2610e11b6a0199ce8b`. The Windows DPAPI CurrentUser archive and recovery manifest are under `%LOCALAPPDATA%\Codex\Backups\immxrsive-prod-stack-2026-11-28-acnwbxqz\`, restricted to the operator and SYSTEM. Encrypted SHA-256 `d74068e5ecd30d88368edd163b62b781537692cbb7f6523a5175ce9d4dfa0016`.
- Decrypted the encrypted archive and verified its hash, then restored `public` and `drizzle` into PostgreSQL 17 with networking disabled, no published ports, and referenced roles set to NOLOGIN. At **22:19:11**, row counts and data fingerprints matched for all **52 application and journal tables**. After applying both migrations to the restored copy, verified the legacy project insert and defaults, linked story draft and approved publication, news publication, and student/project inquiry inserts using the old column lists. Rolled back those test writes and removed the isolated database and plaintext archives. The recovery rehearsal covered application schemas. Provider-managed schemas are included in the archive.
- Beginning at **22:19:24**, applied just the two migrations below in one transaction under an advisory lock and a locked journal, with lock and statement timeouts. The only inserts were the two Drizzle journal entries. No production content was inserted, updated, or deleted.

| Order | Migration | SHA-256 of committed SQL |
| --- | --- | --- |
| 1 | `20261128191143_curated_showcase` (#25) | `45cbcf63211d025b5f79733bbd95b82717dae62ee09a720e67efe7eda11446dc` |
| 2 | `20261128210634_stories_without_profile` (#26) | `c56ec6cb7bad8f597702aabe0f25318369a65d8a490d667ba5915a94beac4b8b` |

- Verified before commit and through a fresh read-only connection at **22:19:29**. All 18 journal hashes and timestamps match. Verified ten columns, seven validated checks and three foreign keys, both enum labels, and the private story-email index. The migrations altered existing tables. RLS stayed enabled, with zero policies and no effective PUBLIC, anon, or authenticated table or column grants across `projects`, `articles`, `inquiries`, `media_assets`, `admin_credit_emails`, and `project_screenshots`.
- The current live deployment returned HTTP 200 after migration on `/`, `/updates`, `/projects`, `/partners`, `/talent`, `/world`, `/updates/rss.xml`, `/sitemap.xml`, and `/contact`. `/api/world/stories` remained HTTP 404 on the rollback deployment, as it was before migration. No merge or deployment was performed.

For application recovery, use the same Windows profile to decrypt the DPAPI archive into an ACL-restricted temporary file, verify the plaintext checksum, and restore `public` and `drizzle` with pg_restore 18.6 and stop-on-error. Prepare the `drizzle` schema and referenced NOLOGIN roles first. Recovery into production is a separate operation.
