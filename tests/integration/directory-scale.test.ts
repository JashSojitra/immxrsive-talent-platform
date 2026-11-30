import "./setup";

import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test } from "vitest";
import { GET } from "@/app/api/v1/talent/route";
import { createDatabase } from "@/db/client";
import type { TalentDirectoryResponse } from "@/db/queries/talent";
import { authUsers, studentProfiles } from "@/db/schema";
import { importLegacyExport } from "@/fixtures/legacy-import";
import { queryPublicProjectDirectory } from "@/projects/public-directory";
import scale from "../../data/fixtures/final/scale_fixture.json";

const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!);
const publicStudents = scale.students.filter(student => student.publication === "published");

beforeAll(() => migrate(db, { migrationsFolder: "drizzle" }));
afterAll(() => client.end());

async function fetchTalent(query = "") {
  const response = await GET(new Request(`http://localhost/api/v1/talent${query}`));
  expect(response.status).toBe(200);
  const text = await response.text();
  return { text, bytes: Buffer.byteLength(text, "utf8"), body: JSON.parse(text) as TalentDirectoryResponse };
}

test("20 and 220 imported students yield similarly sized first pages", async () => {
  const sample = publicStudents.slice(0, 20);
  const sampleIds = new Set(sample.map(student => student.id));
  await importLegacyExport(db, {
    ...scale,
    students: sample,
    projects: scale.projects.filter(project => project.contributors.every(c => sampleIds.has(c.student_id))),
  });
  const small = await fetchTalent();
  expect(small.body.count).toBe(20);
  expect(small.body.items).toHaveLength(20);

  const report = await importLegacyExport(db, scale);
  expect(report.validation.source_counts).toEqual({ students: 220, projects: 110, companies: 25, collaborations: 0 });
  expect(report.validation.broken_references).toEqual([]);
  expect(report.counts.students).toMatchObject({ created: 200, skipped: 20 });
  const large = await fetchTalent();
  expect(large.body.count).toBe(publicStudents.length);
  expect(large.body.items).toHaveLength(24);
  expect(large.bytes / small.bytes).toBeLessThan(1.35);
  expect(large.body.items.slice(0, 20).map(item => item.id)).toEqual(small.body.items.map(item => item.id));
  expect(large.text).not.toMatch(/demo\d+\.example\.test|resume|@example\.test/i);

  const second = await fetchTalent("?page=2");
  expect(second.body).toMatchObject({ page: 2, count: publicStudents.length });
  expect(second.body.items).toHaveLength(24);
  const firstIds = new Set(large.body.items.map(item => item.id));
  expect(second.body.items.some(item => firstIds.has(item.id))).toBe(false);

  const allProjects = await queryPublicProjectDirectory(db, { q: "", domain: "", managed: "", page: 1 });
  expect(allProjects.total).toBe(110);
  expect(allProjects.items).toHaveLength(24);
  expect(allProjects.items.every(project => project.media.length === 0)).toBe(true);
  const secondProjectPage = await queryPublicProjectDirectory(db, { q: "", domain: "", managed: "", page: 2 });
  expect(secondProjectPage.items.map(project => project.title)).toEqual(scale.projects.slice(24, 48).map(project => project.title));
  const selectedProject = await queryPublicProjectDirectory(db, {
    q: scale.projects.at(-1)!.title, domain: "", managed: "", page: 1,
  });
  expect(selectedProject.items.map(project => project.title)).toEqual([scale.projects.at(-1)!.title]);

  const owner = randomUUID();
  await db.insert(authUsers).values({ id: owner, name: "Synthetic Student 001 Account", email: "private-scale@example.test" });
  const [profile] = await db.insert(studentProfiles).values({
    ownerUserId: owner, studentStatus: "alumni", publicationStatus: "published",
    headline: "Cross-source filter evidence private-scale@example.test",
  }).returning({ id: studentProfiles.id });
  const combined = await fetchTalent();
  expect(combined.body.count).toBe(publicStudents.length + 1);
  expect(combined.body.items[1]?.id).toBe(profile.id);
  expect(combined.text).not.toContain("private-scale@example.test");
  const filtered = await fetchTalent("?q=Cross-source&status=alumni");
  expect(filtered.body.count).toBe(1);
  expect(filtered.body.items.map(item => item.id)).toEqual([profile.id]);
});
