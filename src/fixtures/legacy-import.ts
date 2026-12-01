import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import type { Database } from "@/db/client";
import {
  legacyIdentityMap, legacyStudentImport, partnerCollaborationProjects,
  partnerCollaborations, partnerCompanies, projects, skills, students,
} from "@/db/schema";
import { publicContactSafeUrl, redactPublicContact } from "@/lib/public-contact";
import { companyWebsiteUrl, normalizedDomain } from "@/partners/policy";
import { safeEvidenceUrl } from "@/projects/evidence-url";

import { importFixtureData } from "./import";
import { legacyExportSchema } from "./legacy-schema";
import { normalizeSkillName, type FixtureData } from "./schema";

type Entity = typeof legacyIdentityMap.$inferSelect.entityType;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
const entities = ["students", "projects", "companies", "collaborations"] as const;

export async function importLegacyExport(
  db: Database,
  raw: unknown,
  options: { dryRun?: boolean; authorize?: (tx: Transaction) => Promise<unknown> } = {},
) {
  const source = legacyExportSchema.parse(raw);
  const source_counts = {
    students: source.students.length,
    projects: source.projects.length,
    companies: source.companies.length,
    collaborations: source.collaborations.length,
  };
  const newCounts = () => ({ created: 0, updated: 0, skipped: 0, conflict: 0 });
  const counts = { students: newCounts(), projects: newCounts(), companies: newCounts(), collaborations: newCounts() };
  const issues: { entity: Entity; legacy_id: string; code: string; reference?: string }[] = [];
  const conflicts = new Set<string>();
  const key = (entity: Entity, legacyId: string) => `${entity}:${legacyId}`;
  function issue(entity: Entity, legacy_id: string, code: string, reference?: string) {
    issues.push({ entity, legacy_id, code, ...(reference ? { reference } : {}) });
    conflicts.add(key(entity, legacy_id));
  }

  const repeated = new Set<string>();
  for (const entity of entities) {
    const seen = new Set<string>();
    for (const row of source[entity]) {
      if (seen.has(row.legacy_id)) {
        repeated.add(key(entity, row.legacy_id));
        issue(entity, row.legacy_id, "duplicate_legacy_id");
      }
      seen.add(row.legacy_id);
    }
    counts[entity].skipped += source[entity].filter(row => repeated.has(key(entity, row.legacy_id))).length;
  }
  const unique = (entity: Entity, id: string) => !repeated.has(key(entity, id));
  const studentRows = source.students.filter(row => unique("students", row.legacy_id));
  const projectRows = source.projects.filter(row => unique("projects", row.legacy_id));
  const companyRows = source.companies.filter(row => unique("companies", row.legacy_id));
  const collaborationRows = source.collaborations.filter(row => unique("collaborations", row.legacy_id));
  const studentsById = new Map(studentRows.map(row => [row.legacy_id, row]));
  const emails = new Map<string, string>();
  const duplicate_student_candidates = studentRows.flatMap(row => {
    const first = row.email && emails.get(row.email);
    if (row.email && !first) emails.set(row.email, row.legacy_id);
    const suggested = row.possible_duplicate_of;
    const target = suggested && suggested !== row.legacy_id && studentsById.has(suggested) ? suggested : first;
    if (suggested && target !== suggested) issue("students", row.legacy_id, "invalid_duplicate_reference", suggested);
    if (!target) return [];
    const reason = row.email && row.email === studentsById.get(target)?.email ? "same email" : "source duplicate marker";
    conflicts.add(key("students", row.legacy_id));
    return [{ legacy_id: row.legacy_id, possible_duplicate_of: target, reason }];
  });
  // Match the source reconciliation list. Duplicate candidates are reported
  // separately, and a historical claimed marker never creates local ownership.
  const duplicateStudents = new Set(duplicate_student_candidates.map(row => row.legacy_id));
  const unclaimed_profiles = studentRows.filter(row => !row.claimed && !duplicateStudents.has(row.legacy_id))
    .map(row => row.legacy_id);
  const broken_references: { project_legacy_id: string; student_legacy_id: string }[] = [];
  const validation = {
    source_counts, duplicate_student_candidates, broken_references, unclaimed_profiles,
    notes: [
      "Repeated import of identical legacy IDs must not create duplicates.",
      "Preserve shared-project contributor relationships and private collaboration visibility.",
    ],
  };

  function publicLinks(entity: "students" | "projects", id: string, values: Record<string, string>) {
    return Object.fromEntries(Object.entries(values).flatMap(([type, value]) => {
      const url = safeEvidenceUrl(value);
      if (url && publicContactSafeUrl(url)) return [[type, url]];
      issue(entity, id, "invalid_or_private_link", type);
      return [];
    }));
  }

  return db.transaction(async tx => {
    await options.authorize?.(tx);
    // Serialize imports across the CLI and staff endpoint, including their reports.
    await tx.execute(sql`select pg_advisory_xact_lock(192843, 17)`);
    const mappings = new Map((await tx.select().from(legacyIdentityMap))
      .map(row => [key(row.entityType, row.legacyId), row]));
    const pending: (typeof legacyIdentityMap.$inferInsert)[] = [];
    const internalId = (entity: Entity, id: string) => mappings.get(key(entity, id))?.internalId ?? randomUUID();
    const originalStudentIds = new Map(studentRows.map(row => [row.legacy_id, internalId("students", row.legacy_id)]));
    const originalCompanyIds = new Map(companyRows.map(row => [row.legacy_id, internalId("companies", row.legacy_id)]));
    const mergedStudents = new Map((await tx.select({ id: students.id, survivor: students.mergedIntoId }).from(students)
      .where(isNotNull(students.mergedIntoId))).map(row => [row.id, row.survivor]));
    const mergedCompanies = new Map((await tx.select({ id: partnerCompanies.id, survivor: partnerCompanies.mergedIntoId })
      .from(partnerCompanies).where(isNotNull(partnerCompanies.mergedIntoId))).map(row => [row.id, row.survivor]));
    const studentIds = new Map([...originalStudentIds].map(([legacyId, id]) => [legacyId, mergedStudents.get(id) ?? id]));
    const projectIds = new Map(projectRows.map(row => [row.legacy_id, internalId("projects", row.legacy_id)]));
    const companyIds = new Map([...originalCompanyIds].map(([legacyId, id]) => [legacyId, mergedCompanies.get(id) ?? id]));
    const projectTargets = [...projectIds.values()];
    if (projectTargets.length) {
      const currentProjects = await tx.select({ id: projects.id, origin: projects.origin }).from(projects)
        .where(inArray(projects.id, projectTargets)).for("update");
      const blocked = new Set(currentProjects.filter(row => row.origin !== "legacy_fixture").map(row => row.id));
      for (const [legacyId, id] of projectIds) {
        if (!blocked.has(id)) continue;
        issue("projects", legacyId, "project_owned_outside_legacy_import");
        counts.projects.skipped++;
        projectIds.delete(legacyId);
      }
    }

    function changed(entityType: Entity, legacyId: string, id: string, content: unknown) {
      const sourceDigest = createHash("sha256").update(JSON.stringify(content)).digest("hex");
      const previous = mappings.get(key(entityType, legacyId));
      if (previous?.sourceDigest === sourceDigest) {
        counts[entityType].skipped++;
        return false;
      }
      counts[entityType][previous ? "updated" : "created"]++;
      pending.push({ entityType, legacyId, internalId: id, sourceDigest });
      return true;
    }

    const fixture: FixtureData = { students: [], projects: [], skills: [] };
    const metadata: Array<{
      source: typeof legacyStudentImport.$inferInsert;
      seeking: boolean;
      retired: boolean;
    }> = [];
    // Resolve imported spelling against the existing vocabulary before reconciling associations.
    const requestedSkills = studentRows.flatMap(row => row.skills.map(redactPublicContact)).filter(Boolean);
    const normalizedSkills = [...new Set(requestedSkills.map(normalizeSkillName))];
    const existingSkills = normalizedSkills.length
      ? await tx.select({ id: skills.id, name: skills.name, normalizedName: skills.normalizedName }).from(skills)
        .where(inArray(skills.normalizedName, normalizedSkills))
      : [];
    const namesBySkill = new Map(existingSkills.map(row => [row.normalizedName, row.name]));
    for (const name of requestedSkills) {
      const normalized = normalizeSkillName(name);
      if (!namesBySkill.has(normalized)) namesBySkill.set(normalized, name);
    }
    for (const row of studentRows) {
      const id = originalStudentIds.get(row.legacy_id)!;
      if (mergedStudents.has(id)) {
        counts.students.skipped++;
        continue;
      }
      const student: FixtureData["students"][number] = {
        id, name: redactPublicContact(row.name), headline: redactPublicContact(row.headline),
        program: redactPublicContact(row.program), status: row.status,
        profile_status: row.publication === "published" ? "published" : "unpublished",
        availability: row.availability,
        skills: [...new Set(row.skills.map(redactPublicContact).filter(Boolean).map(name =>
          namesBySkill.get(normalizeSkillName(name))!))],
        project_ids: [],
        links: publicLinks("students", row.legacy_id, row.links),
      };
      const privateMetadata = {
        studentId: id, legacyEmail: row.email ?? null, sourceClaimed: row.claimed,
        availabilityConfirmed: row.availability_confirmed ?? null,
      };
      if (changed("students", row.legacy_id, id, row.publication === "retired" ? [student, privateMetadata, "retired"] : [student, privateMetadata])) {
        fixture.students.push(student);
        metadata.push({ source: privateMetadata, seeking: row.availability.length > 0, retired: row.publication === "retired" });
      }
    }

    for (const row of projectRows) {
      const id = projectIds.get(row.legacy_id);
      if (!id) continue;
      const seen = new Set<string>();
      const roles = new Map<string, Set<string>>();
      for (const { student_legacy_id, role } of row.contributors) {
        const studentId = studentIds.get(student_legacy_id);
        if (!studentId) {
          broken_references.push({ project_legacy_id: row.legacy_id, student_legacy_id });
          conflicts.add(key("projects", row.legacy_id));
          continue;
        }
        if (seen.has(student_legacy_id)) {
          issue("projects", row.legacy_id, "duplicate_contributor", student_legacy_id);
          continue;
        }
        seen.add(student_legacy_id);
        const studentRoles = roles.get(studentId) ?? new Set<string>();
        studentRoles.add(redactPublicContact(role));
        roles.set(studentId, studentRoles);
      }
      const contributors = [...roles].map(([student_id, studentRoles]) => ({ student_id, role: [...studentRoles].join(" / ") }));
      const project = {
        id, title: redactPublicContact(row.title), description: redactPublicContact(row.description),
        domain: redactPublicContact(row.domain), contributors,
        technologies: [...new Set(row.technologies.map(redactPublicContact))].filter(Boolean),
        links: publicLinks("projects", row.legacy_id, { ...row.links, ...(row.demo_url ? { playable: row.demo_url } : {}), ...(row.repository ? { repository: row.repository } : {}) }),
      };
      if (changed("projects", row.legacy_id, id, project)) fixture.projects.push(project);
    }

    if (!options.dryRun && (fixture.students.length || fixture.projects.length)) {
      fixture.skills = [...new Set(fixture.students.flatMap(row => row.skills))];
      const existingSkillIds = new Map(existingSkills.map(row => [row.name, row.id]));
      await importFixtureData(tx, fixture, existingSkillIds);
      for (const { source: row, seeking, retired } of metadata) {
        const [ownership] = await tx.insert(legacyStudentImport).values(row).onConflictDoUpdate({
          target: legacyStudentImport.studentId,
          set: { legacyEmail: row.legacyEmail, availabilityConfirmed: row.availabilityConfirmed, sourceClaimed: row.sourceClaimed },
        }).returning({ owner: legacyStudentImport.ownerUserId });
        if (!ownership.owner) {
          await tx.update(students).set({
            availabilityState: seeking ? "active-talent" : "showcase-only",
            availabilityLastConfirmed: row.availabilityConfirmed,
          }).where(eq(students.id, row.studentId));
        }
        if (retired) {
          await tx.update(students).set({ retiredAt: new Date(), profileStatus: "unpublished", retiredWithPublicCredit: true })
            .where(and(eq(students.id, row.studentId), isNull(students.retiredAt), eq(students.publicationManagedLocally, false)));
        }
      }
    }

    const domains = new Map<string, string>();
    for (const row of companyRows) {
      const id = originalCompanyIds.get(row.legacy_id)!;
      const website = row.domain && /^[a-z0-9.-]+$/i.test(row.domain)
        ? companyWebsiteUrl(`https://${row.domain}`) : null;
      if (row.domain && !website) issue("companies", row.legacy_id, "invalid_company_domain");
      const domain = website ? normalizedDomain(website) : null;
      const matchingDomain = domain && domains.get(domain);
      if (row.possible_duplicate_of || matchingDomain) {
        const target = row.possible_duplicate_of ?? matchingDomain;
        issue("companies", row.legacy_id, target && companyIds.has(target) && target !== row.legacy_id
          ? "company_duplicate_candidate" : "invalid_duplicate_reference", target || undefined);
      }
      if (domain && !matchingDomain) domains.set(domain, row.legacy_id);
      if (mergedCompanies.has(id)) {
        counts.companies.skipped++;
        continue;
      }
      const content = {
        name: redactPublicContact(row.name), website: website ?? "", description: redactPublicContact(row.description),
        sector: redactPublicContact(row.sector), location: redactPublicContact(row.location),
      };
      if (changed("companies", row.legacy_id, id, [content, domain]) && !options.dryRun) {
        await tx.insert(partnerCompanies).values({ id, content, normalizedDomain: domain, status: "published" })
          .onConflictDoUpdate({
            target: partnerCompanies.id,
            set: { content, normalizedDomain: domain, version: sql`${partnerCompanies.version} + 1`, updatedAt: new Date() },
          });
      }
    }

    for (const row of collaborationRows) {
      const companyId = companyIds.get(row.company_legacy_id);
      if (!companyId) {
        issue("collaborations", row.legacy_id, "missing_company", row.company_legacy_id);
        counts.collaborations.skipped++;
        continue;
      }
      const linkedProjects = [...new Set(row.project_legacy_ids.flatMap(legacyId => {
        const id = projectIds.get(legacyId);
        if (id) return [id];
        issue("collaborations", row.legacy_id, "missing_project", legacyId);
        return [];
      }))];
      const id = internalId("collaborations", row.legacy_id);
      const content = {
        companyId, title: redactPublicContact(row.title), description: redactPublicContact(row.description),
        outcome: redactPublicContact(row.outcome), year: row.year ?? (row.date ? Number(row.date.slice(0, 4)) : null),
        date: row.date ?? null, status: row.status, visibility: row.visibility,
        projectIds: linkedProjects, participantIds: [],
      };
      if (!changed("collaborations", row.legacy_id, id, content) || options.dryRun) continue;
      await tx.insert(partnerCollaborations).values({ id, companyId, content }).onConflictDoUpdate({
        target: partnerCollaborations.id,
        set: {
          companyId,
          content: sql`jsonb_set(excluded.content, '{participantIds}', coalesce(${partnerCollaborations.content}->'participantIds', '[]'::jsonb))`,
          version: sql`${partnerCollaborations.version} + 1`,
        },
      });
      await tx.delete(partnerCollaborationProjects).where(eq(partnerCollaborationProjects.collaborationId, id));
      if (linkedProjects.length) {
        await tx.insert(partnerCollaborationProjects).values(linkedProjects.map(projectId => ({ collaborationId: id, projectId })));
      }
    }

    if (!options.dryRun && pending.length) {
      await tx.insert(legacyIdentityMap).values(pending).onConflictDoUpdate({
        target: [legacyIdentityMap.entityType, legacyIdentityMap.legacyId],
        set: { sourceDigest: sql`excluded.source_digest` },
      });
    }
    for (const entity of entities) {
      counts[entity].conflict = [...conflicts].filter(entry => entry.startsWith(`${entity}:`)).length;
    }
    return { dryRun: options.dryRun ?? false, validation, counts, issues };
  });
}

export type LegacyImportReport = Awaited<ReturnType<typeof importLegacyExport>>;
