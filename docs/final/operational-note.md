# Operational note

Vercel deploys the application from `main` and uses Supabase Postgres. Confirm Vercel's deployed commit against `FINAL-submission`. Apply schema changes using the verified production procedure. Confirm the database identity and migration journal hashes against committed SQL, take a restricted backup and rehearse its restore on an isolated database, apply only the pending migrations in a locked transaction, then verify the journal, schema, grants and public smoke checks. Record the evidence separately for this candidate. [Production migration procedure and rehearsal evidence](../production-showcase-stories-migrations-2026-11-28.md), [demo migration verification](../production-project-demo-embeds-migration-2026-11-28.md).

GitHub OAuth supports sign-in. Gmail SMTP or Resend delivers institutional verification, depending on `EMAIL_PROVIDER`. The GitHub API supplies repository import suggestions. Company-site fetches and media/demo hosts have independent availability. Use manual entry for failed imports, retry verification after delivery recovers, and use screenshots, walkthroughs or project details when a demo fails.

For failures, capture the UTC time, route, operation, error code and request ID when available. Check staff **Diagnostics** at `/admin/diagnostics` (server-rendered for staff; there is no public diagnostics endpoint) and correlate with Vercel server logs. Check `/admin/activity` for staff actions. Keep database URLs, OAuth and mail credentials, Better Auth secrets, verification tokens, and private record contents out of public reports and client configuration. Use server-side Vercel variables and approved operator secret storage. [Configuration variable names](../../.env.example).

## Post-grading fixture retirement

Use an approved operator session. Set `DATABASE_URL` for the intended database and preview before applying. Review the logical database identity and listed IDs against the recorded grading imports, especially if staff merged any grading records. Supply the internal account ID of the authorized XR administrator or platform super administrator for the audit ledger.

```sh
npm run fixtures:retire-grading -- --dry-run
npm run fixtures:retire-grading -- --actor <staff-account-id>
npm run fixtures:retire-grading -- --dry-run
```

The command scopes writes to student, project and company identity-map entries for the supplied legacy and scale fixtures. It retires students, takes projects and companies out of publication using their existing unpublished and draft states, and records changes in `/admin/activity`. It preserves rows, identity mappings and historical relationships. After applying, expect an empty preview. Verify the public directories and direct links, and check any separately hosted demo assets or earlier fixtures against the grading inventory. Handle separately hosted or unmapped demo material through its owning workflow.
