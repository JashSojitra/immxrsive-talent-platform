# Run the platform on any host

The platform is a Next.js app with a PostgreSQL database. It runs the same way everywhere: as a container (recommended), as a plain Node.js server, or on Vercel. Every setting comes from environment variables at run time. Nothing about the host is built into the code, so moving it never means a rebuild.

This page is enough to start it on a new host. It covers:

1. [What you need](#1-what-you-need)
2. [Settings (environment variables)](#2-settings-environment-variables)
3. [Prepare the database](#3-prepare-the-database)
4. [Start the app](#4-start-the-app) (container, plain Node.js or Vercel)
5. [GitHub sign-in on a new address](#5-github-sign-in-on-a-new-address)
6. [Check that it works](#6-check-that-it-works)
7. [Worked example: a lab machine behind a Cloudflare tunnel](#7-worked-example-a-lab-machine-behind-a-cloudflare-tunnel)
8. [Deployment checklist](#8-deployment-checklist-any-host)

## 1. What you need

- **A PostgreSQL database**, version 15 or newer (17 is what production and CI use). Any provider works: Supabase, a managed cloud Postgres, or a `postgres:17` container on the same machine.
- **Somewhere to run the app**, one of:
  - **Docker** (or Podman). Build the image from this repo's `Dockerfile`.
  - **Node.js 22.13 or newer**, to run it without a container.
  - **Vercel**, which builds the same code with no extra setup.
- **A public HTTPS address** for the app, for example `https://xr.dilab.ca` or `https://platform-test.dilab.ca`.
- **A GitHub OAuth app** for sign-in ([section 5](#5-github-sign-in-on-a-new-address)).
- **An email sender** for student verification: a Gmail account with an app password, or a Resend API key. Any SMTP relay also works through the Gmail setting.

## 2. Settings (environment variables)

Put these in an `.env` file (never commit it) or in your host's settings screen. `.env.example` in the repo has the same list with placeholders.

| Variable | Required | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection the app uses, e.g. `postgres://user:password@host:5432/immxrsive`. |
| `DATABASE_MIGRATION_URL` | For migrations | Connection used to apply migrations. Must point at the same database as `DATABASE_URL`, usually with a role allowed to change the schema. If missing, `DATABASE_URL` is used. |
| `SITE_URL` | Yes | The public address, e.g. `https://xr.dilab.ca`. Used for links in page metadata, the sitemap, RSS and robots.txt. There is no default: the app refuses to guess. |
| `BETTER_AUTH_URL` | Yes | The public address that sign-in and verification links use. Normally the same as `SITE_URL`. Must be `https://` in production. |
| `BETTER_AUTH_SECRET` | Yes | A random secret of at least 32 characters. It signs sessions, so keep it stable: changing it signs everyone out. Generate one with `openssl rand -base64 48`. |
| `GITHUB_CLIENT_ID` | Yes | Client ID of the GitHub OAuth app for this address. |
| `GITHUB_CLIENT_SECRET` | Yes | Client secret of that GitHub OAuth app. |
| `EMAIL_PROVIDER` | Yes | `gmail` (SMTP) or `resend`. It picks how verification emails are sent. |
| `GMAIL_SMTP_USER` | With `gmail` | The SMTP login, e.g. a Gmail address, or the login a relay such as Brevo gives you. It is also the sender unless `AFFILIATION_EMAIL_FROM` is set. |
| `GMAIL_SMTP_APP_PASSWORD` | With `gmail` | The SMTP password: a Google [app password](https://myaccount.google.com/apppasswords) for Gmail (not its normal password), or the relay's SMTP key. |
| `GMAIL_SMTP_HOST` | No | Sends through another SMTP server instead of Gmail, e.g. a university relay. Default `smtp.gmail.com`. |
| `GMAIL_SMTP_PORT` | No | Port for that server. Default `465` (TLS from the start). Other ports use STARTTLS when offered. |
| `RESEND_API_KEY` | With `resend` | Resend API key. |
| `AFFILIATION_EMAIL_FROM` | With `resend`; optional with `gmail` | Sender, e.g. `NCoE ImmXrsive <ncoe@dilab.ca>` or just `ncoe@dilab.ca`. With `resend` the domain must be verified in Resend. With `gmail` (SMTP) it becomes the From address and envelope sender, separate from the SMTP login, which relays such as Brevo require. Leave it unset with a plain Gmail account: the sender is then the login itself. |
| `AFFILIATION_EMAIL_REPLY_TO` | No | Where replies to the verification email go, e.g. `ncoe@dilab.ca`. Works with both providers. |
| `ALGOMA_APPROVED_EMAIL_DOMAINS` | No | Comma-separated university email domains that can verify. Default `algomau.ca`. |
| `AFFILIATION_VERIFICATION_TTL_MINUTES` | No | How long a verification link works, 1–30 minutes. Default `30`. |
| `LEGACY_HOST` | No | An old host name that should redirect to `SITE_URL`, e.g. `immxrsive-talent-platform.vercel.app` after a move. Leave it unset on a new host. Requests forwarded by the xr.dilab.ca hub are never redirected. |
| `PORT` | No | Port the server listens on. Default `3000`. |

Only used for development and tests, never on a host: `TEST_DATABASE_URL`, `DEVELOPMENT_DATABASE_URL`, `IMMXRSIVE_BROWSER_TEST_RUNTIME`.

## 3. Prepare the database

The app needs its schema in place before it starts. The migrations are in `drizzle/` and only ever add to the schema; they never delete data.

**A brand-new, empty Postgres (not Supabase).** The migrations lock down two roles that Supabase creates automatically. Create them once:

```sql
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
```

**Apply the migrations**, choosing whichever fits:

```bash
# with the container image (section 4)
docker run --rm --env-file .env immxrsive-platform migrate

# or from a checkout of the repo, with Node.js
npm ci
npm run db:migrate          # reads DATABASE_MIGRATION_URL, else DATABASE_URL, from .env.local or the shell
```

Running it again is safe: it applies only migrations the database does not have yet.

**A copy of the production data.** Restore a dump into the new database, then run the migrations as above. From a full dump of the Supabase database, restore only the app's schemas, and create the `drizzle` schema first so the migration history loads:

```bash
psql -d immxrsive -c "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE SCHEMA drizzle;"
pg_restore -d immxrsive --no-owner --no-privileges -n public -n drizzle platform-prod.dump
``` For a trial, always work on a copy. The migration runner refuses to touch the protected production Supabase project.

**The first administrator** (only on an empty database). Sign in once with GitHub, then grant that account the top role:

```sql
INSERT INTO studio_roles (user_id, role)
SELECT user_id, 'platform_super_admin' FROM auth_accounts WHERE provider_id = 'github' AND account_id = '<your numeric GitHub user id>';
```

[Administrator operations](admin-onboarding-operations.md) describes the audited procedure used in production.

## 4. Start the app

### Option A: container (recommended)

```bash
docker build -t immxrsive-platform .
docker run --rm --env-file .env immxrsive-platform migrate                                # once per release
docker run -d --name immxrsive --restart unless-stopped --env-file .env -p 3000:3000 immxrsive-platform
```

- The image holds no settings and no secrets. The same image runs on every host.
- It runs as the unprivileged `node` user and listens on port 3000.
- It reports its health at `/api/health`, which Docker's `HEALTHCHECK` uses.
- Uploaded images are stored in the database, so the container keeps nothing on disk and can be replaced at any time.

### Option B: plain Node.js

```bash
npm ci
npm run build                # creates .next/standalone, a self-contained server
npm run db:migrate
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
cd .next/standalone && PORT=3000 HOSTNAME=0.0.0.0 node server.js
```

Keep the process running with a service manager (systemd, pm2 or similar). Pass the settings as environment variables.

### Option C: Vercel

Import the GitHub repo into a Vercel project and add the settings from section 2 under **Settings → Environment Variables**. Vercel builds and runs it with no other changes. Use separate values for Preview and Production, and never point previews at the production database.

### Behind a proxy or tunnel

Put the app behind something that serves HTTPS: Cloudflare Tunnel, nginx, Caddy or the host's load balancer. It must pass the original `Host` header through. `SITE_URL` and `BETTER_AUTH_URL` must be the public HTTPS address, not the internal `http://localhost:3000`.

## 5. GitHub sign-in on a new address

Each address needs its own GitHub OAuth app, because GitHub only returns users to the callback address it has on file.

1. Open GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**. For an organisation, use the organisation's settings instead.
2. Fill in:
   - **Homepage URL:** your public address, e.g. `https://platform-test.dilab.ca`
   - **Authorization callback URL:** that address plus `/api/auth/callback/github`, e.g. `https://platform-test.dilab.ca/api/auth/callback/github`
3. Create a client secret and copy both values into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

When an existing site moves to a new address, either edit the callback URL in its OAuth app or create a new app and swap the two values. Keep `BETTER_AUTH_URL` equal to the address in the callback URL.

## 6. Check that it works

1. Open `https://<your address>/api/health`. It should show `{"ok":true,"database":"ok"}`.
2. Open the home page, `/showcase` and `/student/sign-in`, then sign in with GitHub.
3. Run the end-to-end check from a computer that can reach the app and its database. It creates one throwaway user, uploads an image, extracts a PDF resume and sends a verification email, then removes the user again:

   ```bash
   PLATFORM_URL=https://<your address> DATABASE_URL=<the app's database> BETTER_AUTH_SECRET=<the app's secret> \
     npx tsx scripts/check-container.ts
   ```

   Use it on a test or copied database only. It refuses the production Supabase project. To check the email actually arrives, look in the inbox of the `@algomau.ca` address it reports, or point `MAIL_CHECK_URL` at a mail catcher.

## 7. Worked example: a lab machine behind a Cloudflare tunnel

Goal: the platform runs on a lab computer and is reachable at `https://platform-test.dilab.ca`, without opening any port on the lab network.

**On the lab machine** (Linux with Docker; Windows with Docker Desktop works the same):

1. Get the code and build the image:

   ```bash
   git clone https://github.com/JashSojitra/immxrsive-talent-platform.git
   cd immxrsive-talent-platform
   docker build -t immxrsive-platform .
   ```

2. Start a database for the trial (or use a copy of production, see section 3):

   ```bash
   docker network create immxrsive
   docker run -d --name immxrsive-db --network immxrsive --restart unless-stopped \
     -e POSTGRES_PASSWORD=<a strong password> -e POSTGRES_DB=immxrsive -v immxrsive-db:/var/lib/postgresql/data postgres:17
   docker exec immxrsive-db psql -U postgres -d immxrsive -c "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;"
   ```

3. Write `.env`, with a separate GitHub OAuth app for this address (section 5):

   ```bash
   DATABASE_URL=postgres://postgres:<password>@immxrsive-db:5432/immxrsive
   SITE_URL=https://platform-test.dilab.ca
   BETTER_AUTH_URL=https://platform-test.dilab.ca
   BETTER_AUTH_SECRET=<openssl rand -base64 48>
   GITHUB_CLIENT_ID=<from the OAuth app>
   GITHUB_CLIENT_SECRET=<from the OAuth app>
   EMAIL_PROVIDER=gmail
   GMAIL_SMTP_USER=<SMTP login>
   GMAIL_SMTP_APP_PASSWORD=<app password or relay SMTP key>
   # With a relay such as Brevo, also:
   # GMAIL_SMTP_HOST=smtp-relay.brevo.com
   # GMAIL_SMTP_PORT=587
   # AFFILIATION_EMAIL_FROM=NCoE ImmXrsive <ncoe@dilab.ca>
   # AFFILIATION_EMAIL_REPLY_TO=ncoe@dilab.ca
   ```

4. Migrate and start:

   ```bash
   docker run --rm --network immxrsive --env-file .env immxrsive-platform migrate
   docker run -d --name immxrsive --network immxrsive --restart unless-stopped --env-file .env immxrsive-platform
   ```

**In Cloudflare** (the `dilab.ca` account):

5. Go to **Zero Trust → Networks → Tunnels → Create a tunnel**, choose **Cloudflared**, name it `immxrsive-lab` and copy the tunnel token.
6. Add a **public hostname**: subdomain `platform-test`, domain `dilab.ca`, service `HTTP` → `immxrsive:3000`.
7. Run the connector on the lab machine, on the same Docker network as the app:

   ```bash
   docker run -d --name immxrsive-tunnel --network immxrsive --restart unless-stopped \
     cloudflare/cloudflared:latest tunnel --no-autoupdate run --token <tunnel token>
   ```

8. Open `https://platform-test.dilab.ca/api/health`, then follow section 6.

The tunnel only makes an outgoing connection from the lab machine, so no port on the lab network is opened. Cloudflare provides the HTTPS certificate.

**Updating later:** `git pull`, `docker build -t immxrsive-platform .`, run `migrate`, then replace the container with `docker rm -f immxrsive` and the `docker run` command from step 4.

## 8. Deployment checklist (any host)

Use this list for every release, whatever the host.

**Before**

- [ ] The release's commit is merged, and CI is green on it: tests, browser tests and the container build.
- [ ] Every setting in section 2 is present on the target. Check them without printing secret values. `SITE_URL` and `BETTER_AUTH_URL` are the public HTTPS address.
- [ ] The GitHub OAuth app's callback URL matches `BETTER_AUTH_URL` + `/api/auth/callback/github`.
- [ ] If the release adds migrations: the target database is backed up, and the restore procedure is known.
- [ ] A preview of the change has been checked: a Vercel preview, or the container on a test address.

**Release**

1. Apply migrations to the target database once: `docker run --rm --env-file .env <image> migrate` or `npm run db:migrate`.
2. Deploy the new build: replace the container, restart the Node service, or promote the Vercel deployment.
3. Check `/api/health`, the home page, `/showcase`, a project page with its demo, and GitHub sign-in.
4. If an email or upload area changed, run `scripts/check-container.ts` against a test copy.

**If something is wrong**

- Roll back the app to the previous image tag, commit or Vercel deployment. Migrations only add to the schema, so the previous build keeps working with the newer database.
- Never drop tables or restore an old backup to "undo" a release unless that is separately approved. Restoring a backup loses everything written since it was taken.

Course-specific release history and evidence are kept in the dated `docs/release-*` and `docs/production-*` files.
