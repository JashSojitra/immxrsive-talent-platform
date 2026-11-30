import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";

const booksMigration = readFileSync("drizzle/20261129195824_student_story_books.sql", "utf8");
const diagnosticsMigration = readFileSync("drizzle/20261130181057_demo_availability_diagnostics.sql", "utf8");
const assignmentMigration = readFileSync("drizzle/0015_purple_hiroim.sql", "utf8");
const demoMigration = readFileSync("drizzle/20261128225046_project_demo_embeds.sql", "utf8");
const updatesMigration = readFileSync("drizzle/0014_special_alex_power.sql", "utf8");
const adminMigration = readFileSync("drizzle/0012_cooing_shatterstar.sql", "utf8");
const partnerMigration = readFileSync("drizzle/0013_r4_partners.sql", "utf8");
// Final Release migrations (2026-11-30 onward) are checked uniformly so each
// new migration must harden every table it creates.
const finalReleaseMigrations = readdirSync("drizzle")
  .filter((file) => /^2026113\d{7}_.+\.sql$/.test(file) || /^202612\d{8}_.+\.sql$/.test(file))
  .sort()
  .map((file) => ({ file, source: readFileSync(`drizzle/${file}`, "utf8") }));
const schemaSource = readFileSync("src/db/schema.ts", "utf8");
const migrationSource = readFileSync("drizzle/0007_harden_data_api.sql", "utf8");
const joinMigration = readFileSync("drizzle/0010_r3_project_join_requests.sql", "utf8");
const studioMigration = readFileSync("drizzle/0011_r31_xr_studio.sql", "utf8");
const sharedMigration = readFileSync("drizzle/0009_r3_shared_projects.sql", "utf8");
const productionMigration = readFileSync(
  "docs/release-2-production-security-hardening.sql",
  "utf8",
);
const productionAudit = readFileSync(
  "docs/release-2-production-security-audit.sql",
  "utf8",
);
const productionPostcheck = readFileSync(
  "docs/release-2-production-security-postcheck.sql",
  "utf8",
);

// Source verification only: tolerate checkout CRLF, preserving every other byte.
// This helper is never used by migration application or runtime hashing.
function sourceChecksum(source: Buffer) {
  const bytes = [...source].filter((byte, index) => !(byte === 13 && source[index + 1] === 10));
  return createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

const expectedMigrationHash = "3d9c718bef8edb14d3bcbd8bff858f6f5d822776548d69ed6c1532a63df9fe92";

function applicationTables(source: string) {
  return [...source.matchAll(/pgTable\(\s*["']([^"']+)["']/g)]
    .map((match) => match[1])
    .sort();
}

function protectedTables(source: string) {
  const array = source.match(/application_tables constant text\[\] := ARRAY\[([\s\S]*?)\];/);
  if (!array) throw new Error("Application table allowlist is missing.");
  return [...array[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]).sort();
}

describe("database Data API hardening", () => {
  test("protects every application-owned table in both migrations", () => {
    const expected = applicationTables(schemaSource);

    const historical = protectedTables(migrationSource);
    expect(historical).toHaveLength(24);
    expect(protectedTables(productionMigration)).toEqual(historical);
    const adminTables = [...adminMigration.matchAll(/CREATE TABLE "([a-z_]+)"/g)].map(m => m[1]);
    expect(adminTables).toHaveLength(3);
    for (const table of adminTables) {
      expect(adminMigration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      expect(adminMigration).toContain(`public.${table}`);
    }
    expect(adminMigration).toMatch(/REVOKE ALL PRIVILEGES ON TABLE[\s\S]*?FROM PUBLIC, anon, authenticated/);
    expect(adminMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    const partnerTables = [...partnerMigration.matchAll(/CREATE TABLE "([a-z_]+)"/g)].map(m => m[1]);
    expect(partnerTables).toHaveLength(9);
    expect(partnerMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(partnerMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    const updatesTables = ["articles", "media_assets"];
    for (const table of updatesTables) expect(updatesMigration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    expect(updatesMigration).toContain("REVOKE ALL PRIVILEGES");
    const assignmentTables = ["admin_credit_emails", "project_screenshots"];
    for (const table of assignmentTables) expect(assignmentMigration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    expect(assignmentMigration).toContain("REVOKE ALL PRIVILEGES");
    const demoTables = ["project_demo_settings", "project_demo_trust_events"];
    for (const table of demoTables) { expect(demoMigration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`); expect(demoMigration).toContain(`public.${table}`); }
    expect(demoMigration).toContain("REVOKE ALL PRIVILEGES");
    expect(demoMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    const bookTables = ["featured_people", "article_students"];
    for (const table of bookTables) expect(booksMigration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    expect(booksMigration).toContain("REVOKE ALL ON featured_people, article_students FROM PUBLIC");
    expect(booksMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    const finalReleaseTables: string[] = [];
    for (const { file, source } of finalReleaseMigrations) {
      const tables = [...source.matchAll(/CREATE TABLE "([a-z_]+)"/g)].map(m => m[1]);
      for (const table of tables) {
        expect(source, file).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
        expect(source, file).toMatch(new RegExp(`REVOKE ALL PRIVILEGES ON TABLE [^;]*public\\.${table}\\b[^;]*FROM PUBLIC`));
        expect(source, file).toMatch(new RegExp(`REVOKE ALL PRIVILEGES ON TABLE [^;]*public\\.${table}\\b[^;]*FROM anon`));
        expect(source, file).toMatch(new RegExp(`REVOKE ALL PRIVILEGES ON TABLE [^;]*public\\.${table}\\b[^;]*FROM authenticated`));
      }
      expect(source, file).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
      finalReleaseTables.push(...tables);
    }
    expect([...finalReleaseTables, ...bookTables, ...demoTables,...assignmentTables, ...updatesTables, ...partnerTables, ...historical, ...protectedTables(sharedMigration), ...protectedTables(joinMigration), ...protectedTables(studioMigration), ...adminTables].sort()).toEqual(expected);
    expect(diagnosticsMigration).toContain('ALTER TABLE "operational_diagnostics" ENABLE ROW LEVEL SECURITY');
    expect(diagnosticsMigration).toContain("REVOKE ALL PRIVILEGES ON TABLE public.operational_diagnostics");
    expect(diagnosticsMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    expect(studioMigration).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(studioMigration).toMatch(/REVOKE ALL PRIVILEGES ON TABLE/);
    expect(studioMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    expect(joinMigration).toMatch(/REVOKE ALL PRIVILEGES ON TABLE/);
    expect(joinMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    expect(sharedMigration).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sharedMigration).toMatch(/REVOKE ALL PRIVILEGES ON TABLE/);
    expect(sharedMigration).toMatch(/FROM PUBLIC, anon, authenticated/);
    expect(sharedMigration).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
  });

  test("uses deny-by-default RLS, grants, and future-object controls", () => {
    for (const source of [migrationSource, productionMigration]) {
      expect(source).toMatch(/ENABLE ROW LEVEL SECURITY/);
      expect(source).toMatch(/REVOKE ALL PRIVILEGES ON TABLE/);
      expect(source).toMatch(/FROM PUBLIC, anon, authenticated/);
      expect(source).toMatch(/ALL SEQUENCES IN SCHEMA public/);
      expect(source).toMatch(/ALL FUNCTIONS IN SCHEMA public/);
      expect(source).toMatch(/ALTER DEFAULT PRIVILEGES FOR ROLE postgres/);
      expect(source).not.toMatch(/CREATE POLICY|GRANT .* TO (anon|authenticated)/);
    }
  });

  test("keeps production scripts target-guarded and free of row reads", () => {
    expect(productionMigration).toMatch(/current_database\(\) <> 'postgres'/);
    expect(productionMigration).toMatch(/current_user <> 'postgres'/);
    expect(productionMigration).not.toMatch(
      /TRUNCATE TABLE|DELETE FROM public\.|UPDATE public\.|INSERT INTO public\./,
    );

    expect(productionAudit).toMatch(/BEGIN TRANSACTION READ ONLY/);
    expect(productionPostcheck).toMatch(/BEGIN TRANSACTION READ ONLY/);
    expect(productionAudit).not.toMatch(/SELECT \* FROM public\./);
    expect(productionPostcheck).not.toMatch(/SELECT \* FROM public\./);
  });

  test("verifies LF and CRLF source against the same legitimate checksum", () => {
    const lf = Buffer.from(migrationSource.replace(/\r\n/g, "\n"));
    const crlf = Buffer.from(lf.toString("utf8").replace(/\n/g, "\r\n"));
    expect(sourceChecksum(lf)).toBe(expectedMigrationHash);
    expect(sourceChecksum(crlf)).toBe(expectedMigrationHash);
  });

  test("rejects content, whitespace, lone CR and final-newline changes", () => {
    const lf = migrationSource.replace(/\r\n/g, "\n");
    for (const changed of [lf.replace("REVOKE", "GRANT"), lf.replace(" ", "  "),
      lf.replace("\n", "\r"), lf.slice(0, -1), `${lf}-- changed\n`]) {
      expect(changed).not.toBe(lf);
      expect(sourceChecksum(Buffer.from(changed))).not.toBe(expectedMigrationHash);
      expect(sourceChecksum(Buffer.from(changed.replace(/\n/g, "\r\n")))).not.toBe(expectedMigrationHash);
    }
  });

  test("synchronizes production with the exact Drizzle migration", () => {
    const migrationHash = sourceChecksum(readFileSync("drizzle/0007_harden_data_api.sql"));

    expect(migrationHash).toBe(expectedMigrationHash);

    expect(productionMigration).toContain(migrationHash);
    expect(productionPostcheck).toContain(migrationHash);
    expect(productionMigration).toContain("1791999181622");
    expect(productionMigration).toMatch(/INSERT INTO drizzle\.__drizzle_migrations/);
    expect(productionMigration).toMatch(/different hash/);
    expect(productionMigration).toMatch(/different timestamp/);
  });
});
