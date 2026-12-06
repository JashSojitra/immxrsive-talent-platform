import "./setup";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, expect, test } from "vitest";
import { createDatabase } from "@/db/client";

const connection = createDatabase(process.env.TEST_DATABASE_URL!);
afterAll(() => connection.client.end());

test.each([12, 13, 20])("upgrade from journal prefix %i preserves populated historical rows and migration evidence", async (upgradeIndex) => {
  const name = `immxrsive_test_upgrade_${randomUUID().replaceAll("-", "")}`;
  await connection.db.execute(sql`CREATE DATABASE ${sql.identifier(name)}`);
  const url = new URL(process.env.TEST_DATABASE_URL!); url.pathname = `/${name}`;
  const isolated = createDatabase(url.toString());
  const { db } = isolated;
  try {
    const [version] = await db.execute(sql`SHOW server_version_num`);
    expect(Number(version.server_version_num)).toBeGreaterThanOrEqual(170000);
    expect(Number(version.server_version_num)).toBeLessThan(180000);
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries[12]?.tag).toBe("0012_cooing_shatterstar");
    expect(journal.entries[13]?.tag).toBe("0013_r4_partners");
    const historical = { ...journal, entries: journal.entries.filter(e => e.idx < upgradeIndex) };
    expect(historical.entries).toHaveLength(upgradeIndex);
    // Keep the exact historical bytes; only the disposable copy's journal is
    // limited to the pre-upgrade state. No source migration or ledger is forged or rewritten.
    const folder = await mkdtemp(join(tmpdir(), "immxrsive-admin-migration-"));
    await mkdir(join(folder, "meta"));
    await writeFile(join(folder, "meta/_journal.json"), JSON.stringify(historical));
    for (const entry of historical.entries) await copyFile(`drizzle/${entry.tag}.sql`, join(folder, `${entry.tag}.sql`));
    await migrate(db, { migrationsFolder: folder });
    const owner = randomUUID(), profile = randomUUID(), member = randomUUID();
    await db.execute(sql`INSERT INTO auth_users(id,name,email) VALUES (${owner},'Synthetic existing owner',${`${owner}@example.test`})`);
    await db.execute(sql`INSERT INTO student_profiles(id,owner_user_id,publication_status,student_status) VALUES (${profile},${owner},'published','current')`);
    await db.execute(sql`INSERT INTO projects(id,title,description,domain,origin,maintainer_user_id,publication_status,version)
      VALUES ('existing-student','Existing student','Historical narrative','XR','student',${owner},'published',7),
             ('existing-legacy','Existing fixture','Original fixture','XR','legacy_fixture',NULL,'published',1),
             ('existing-private','Existing private','Private narrative','XR','student',${owner},'unpublished',3)`);
    await db.execute(sql`INSERT INTO project_memberships(id,project_id,profile_id,state,proposed_role_id,invited_by_user_id,accepted_at)
      VALUES (${member},'existing-student',${profile},'accepted','software-developer',${owner},now())`);
    await db.execute(sql`INSERT INTO project_contributions(membership_id,role_id,statement) VALUES (${member},'software-developer','Historical consented work')`);
    await db.execute(sql`INSERT INTO studio_roles(user_id,role) VALUES (${owner},'platform_super_admin')`);
    await db.execute(sql`INSERT INTO studio_submissions(project_id,submitted_by,state,title,summary,accepted_version,accepted_by,accepted_project_version,published)
      VALUES ('existing-student',${owner},'approved','Original showcase','Original owner approval',1,${owner},7,true)`);
    await db.execute(sql`INSERT INTO studio_events(project_id,actor_user_id,action,note,snapshot)
      VALUES ('existing-student',${owner},'publish','Historical immutable evidence','{"version":7}')`);
    await db.execute(sql`INSERT INTO student_profile_education(profile_id,description,display_order) VALUES (${profile},' Legacy education untouched ',0)`);
    await db.execute(sql`INSERT INTO student_profile_experience(profile_id,description,display_order) VALUES (${profile},'Legacy experience untouched',0)`);
    await db.execute(sql`INSERT INTO skills(id,name,normalized_name,display_order) VALUES ('historical-skill','Historical skill','historical skill',0)`);
    if (upgradeIndex === 20) await db.execute(sql`INSERT INTO articles(slug,category,status,title,featured_person_name,featured_person_email,consent_source,consent_recorded_by,consent_recorded_at,author_display_name,created_by,updated_by) VALUES ('legacy-one','student_success','published','Legacy one','Legacy student','legacy@algomau.ca','Recorded source',${owner},now(),'Editor',${owner},${owner}), ('legacy-two','student_success','published','Legacy two','Legacy student','legacy@algomau.ca','Recorded source',${owner},now(),'Editor',${owner},${owner})`);
    const tables = await db.execute(sql`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`);
    async function historicalRows() {
      const snapshots: Record<string, unknown> = {};
      for (const { tablename } of tables) {
        // The vocabulary migration intentionally adds standard rows; compare the historical set.
        if (tablename === "skills") {
          const [existing] = await db.execute(sql`SELECT jsonb_agg(to_jsonb(s) - 'is_standard') AS rows FROM skills s WHERE id = 'historical-skill'`);
          snapshots.skills = existing.rows; continue;
        }
        const added = ["management_mode", "avatar_media_id", "showcase_featured", "showcase_display_order", "featured_person_id",
          "publication_managed_locally", "availability_state", "availability_last_confirmed", "retired_at", "retired_with_public_credit", "deleted_at", "deleted_by"];
        if (tablename === "student_profile_education" || tablename === "student_profile_experience") added.push("title", "organisation", "location", "start_month", "end_month");
        const [row] = await db.execute(sql`SELECT coalesce(jsonb_agg(to_jsonb(t) - ARRAY[${sql.join(added.map(v => sql`${v}`), sql`, `)}]::text[] ORDER BY (to_jsonb(t) - ARRAY[${sql.join(added.map(v => sql`${v}`), sql`, `)}]::text[])::text),'[]'::jsonb) AS rows FROM public.${sql.identifier(String(tablename))} t`);
        snapshots[String(tablename)] = row.rows;
      }
      return snapshots;
    }
    const before = await historicalRows();
    const ledger = await db.execute(sql`SELECT * FROM drizzle.__drizzle_migrations ORDER BY id`);
    await migrate(db, { migrationsFolder: "drizzle" });
    expect(await db.execute(sql`SELECT * FROM drizzle.__drizzle_migrations`)).toHaveLength(journal.entries.length);
    expect(await historicalRows()).toEqual(before);
    expect(await db.execute(sql`SELECT name FROM skills WHERE name = 'Next.js' AND is_standard`)).toEqual([{ name: "Next.js" }]);
    expect(await db.execute(sql`SELECT description,title,organisation FROM student_profile_education`)).toEqual([{ description: " Legacy education untouched ", title: "", organisation: "" }]);
    expect(await db.execute(sql`SELECT * FROM drizzle.__drizzle_migrations ORDER BY id LIMIT ${upgradeIndex}`)).toEqual(ledger);
    expect(await db.execute(sql`SELECT id,management_mode FROM projects ORDER BY id`)).toEqual([
      { id: "existing-legacy", management_mode: "STUDENT_MANAGED" },
      { id: "existing-private", management_mode: "STUDENT_MANAGED" },
      { id: "existing-student", management_mode: "STUDENT_MANAGED" },
    ]);
    expect(await db.execute(sql`SELECT id FROM projects WHERE showcase_featured OR showcase_display_order <> 0`)).toHaveLength(0);
    expect(await db.execute(sql`SELECT * FROM admin_project_details`)).toHaveLength(0);
    if (upgradeIndex === 20) expect(await db.execute(sql`SELECT count(distinct featured_person_id)::int AS people, count(*)::int AS highlights FROM articles WHERE slug IN ('legacy-one','legacy-two')`)).toEqual([{ people: 1, highlights: 2 }]);
    // Lifecycle columns are additive: historical profiles stay live and showcase-only.
    expect(await db.execute(sql`SELECT id,availability_state,availability_last_confirmed,retired_at,retired_with_public_credit FROM student_profiles`)).toEqual([
      { id: profile, availability_state: "showcase-only", availability_last_confirmed: null, retired_at: null, retired_with_public_credit: false },
    ]);
    // Reapplication uses the ledger and preserves all existing records too.
    await migrate(db, { migrationsFolder: "drizzle" });
    expect(await historicalRows()).toEqual(before);
  } finally {
    await isolated.client.end();
    await connection.db.execute(sql`DROP DATABASE ${sql.identifier(name)} WITH (FORCE)`);
  }
});
