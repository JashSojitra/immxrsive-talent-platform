# Scale and directory media evidence

Use Node 22.12 or later and disposable local PostgreSQL databases. Keep the
Playwright and integration database distinct from the development database, as
required by the project's test database guard.

## Import the supplied dataset

Apply the existing Drizzle migrations to a disposable local development database
and set `DATABASE_URL` for that database. Then run the ordinary legacy import:

```sh
npm run import:legacy -- data/fixtures/final/scale_fixture.json --dry-run
npm run import:legacy -- data/fixtures/final/scale_fixture.json
```

The same file can be selected at `/admin/imports/legacy` as an XR administrator
or platform super administrator. Use **Dry run** followed by **Import**.
The source counts are 220 students, 110 projects, 25 companies and zero
collaborations. On an empty database, 208 published students are eligible for
the talent listing and all 110 projects are eligible for the project listing.
The fixture's reserved `.test` demo URLs produce link warnings under the
ordinary importer URL policy.

## Compare the first-page payloads

```sh
node node_modules/vitest/vitest.mjs run tests/integration/directory-scale.test.ts
```

The test creates a fresh database, imports the first 20 public students from
the fixture, and measures the UTF-8 response body of `GET /api/v1/talent`. It then
imports the complete fixture and repeats the same request. The expected first
pages contain 20 and 24 cards, with totals of 20 and 208 respectively. The
large response must be less than 1.35 times the size of the small response.
The test also checks that page two has distinct IDs, self-service profiles
participate in the same ordering and filters, and project search can find a
fixture beyond the first page.

## Check network traffic at desktop and 390 px

Run the production build and focused browser test through the lab dispatcher
with the repository's normal test database variables set.

```sh
npm run test:browser -- tests/browser/directory-media.spec.ts
```

The test inserts synthetic media, opens both directories, scrolls the
thumbnails into view and checks their decoded widths (128 px for the avatar
and 640 px for the screenshot). It rejects requests for original stored media,
videos, runtime URLs, and frame documents, and checks that the directories
contain no video or iframe elements. It also advances the talent pager by
keyboard and checks for overflow at the configured viewport widths.

For manual evidence, use a fresh browser context, disable cache in the Network
panel, then open and scroll `/talent` and `/projects`. Uploaded listing images
should use `/media/<id>?variant=directory`. Cards without uploaded media use
placeholders. Check that choosing the next page requests a bounded result set
and preserves any filters. Open a detail page separately to inspect its
original media.
