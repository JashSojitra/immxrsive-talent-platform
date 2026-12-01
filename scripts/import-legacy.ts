import "dotenv/config";

import { readFile } from "node:fs/promises";
import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { assertSafeMigrationTarget } from "../src/db/safety";
import { importLegacyExport } from "../src/fixtures/legacy-import";

class ImportUsageError extends Error {}

async function main() {
  const [file, flag, ...extra] = process.argv.slice(2);
  if (!file || file.startsWith("--") || (flag && flag !== "--dry-run") || extra.length) {
    throw new ImportUsageError("Usage: npm run import:legacy -- <file> [--dry-run]");
  }
  let source: unknown;
  try {
    source = JSON.parse(await readFile(file, "utf8"));
  } catch {
    throw new ImportUsageError("Could not read the legacy export as a JSON file.");
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ImportUsageError("DATABASE_URL is required to preview or import the legacy export.");
  try {
    assertSafeMigrationTarget({
      migrationDatabaseUrl: process.env.DATABASE_MIGRATION_URL ?? databaseUrl,
      runtimeDatabaseUrl: databaseUrl,
    });
  } catch (error) {
    throw new ImportUsageError(error instanceof Error ? error.message : "Unsafe database target.");
  }

  const { db, client } = createDatabase(databaseUrl);
  try {
    console.log(JSON.stringify(await importLegacyExport(db, source, { dryRun: flag === "--dry-run" }), null, 2));
  } finally {
    await client.end();
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof z.ZodError) {
    console.error("Invalid legacy export.", error.issues.map(issue => ({
      field: issue.path.join("."), code: issue.code,
    })));
  } else {
    // Driver errors may contain query parameters including private legacy email.
    console.error(error instanceof ImportUsageError
      ? error.message : "Legacy import failed. Check the database connection and migrations.");
  }
  process.exitCode = 1;
}
