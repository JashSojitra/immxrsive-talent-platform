# Diagnostics and demo operations

Run `npm run db:migrate:test` against the guarded disposable PostgreSQL database before acceptance testing. This change introduces the `20261130181057_demo_availability_diagnostics` migration. The runtime database role needs select, insert and delete access to `operational_diagnostics`, plus the existing write access to `project_demo_settings`. The migration enables row-level security and revokes browser-role access to the diagnostics table.

Staff can open **Diagnostics** in the administration sidebar. The page shows up to 100 recent entries from GitHub metadata imports, verification email delivery, company-site imports, embed checks and unexpected API failures. Each entry includes a generated request ID, the timestamp, route template, integration, error class and a predefined message. GitHub import failures include the same ID in the `X-Request-Id` response header. The logger writes the sanitized entry to the server log even if database storage fails. Application reads and writes prune rows older than 30 days. An idle deployment prunes them on its next diagnostic read or write. Log retention outside PostgreSQL depends on the hosting configuration.

A verified maintainer can change demo availability from the project editor. XR administrators and platform super administrators can also change it from the project library. The project and its saved URL stay intact. A replacement URL opens independently in a new tab. Videos, screenshots, sources and project descriptions remain available as fallback evidence.

Fixture acceptance covers a keyboard launch and exit, a signed-in privacy check and the staff diagnostics view. Run the browser tests on a disposable database with the fixture transport configured by Playwright.
