import { and, eq, inArray, max, sql } from "drizzle-orm";

import type { Database } from "@/db/client";
import {
  availabilityOptions,
  legacyStudentImport,
  professionalLinks,
  projectAssets,
  projectContributors,
  projects,
  projectTechnologies,
  skills,
  studentAvailability,
  studentSkills,
  students,
} from "@/db/schema";

import { utcDate } from "@/profile/availability";

import { professionalLinkId, projectAssetId, skillIdForName } from "./ids";
import {
  AVAILABILITY_VALUES,
  normalizeSkillName,
  type FixtureData,
} from "./schema";

type ImportDatabase = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface ImportCounts {
  students: number;
  skills: number;
  studentSkills: number;
  availabilityOptions: number;
  studentAvailability: number;
  professionalLinks: number;
  projects: number;
  projectContributors: number;
  projectTechnologies: number;
  projectAssets: number;
}

export async function importFixtureData(
  db: ImportDatabase,
  fixtureData: FixtureData,
  existingSkillIds?: ReadonlyMap<string, string>,
): Promise<ImportCounts> {
  const skillIds = new Map(
    fixtureData.skills.map((skillName) => [skillName, existingSkillIds?.get(skillName) ?? skillIdForName(skillName)]),
  );
  const newSkillNames = fixtureData.skills.filter(name => !existingSkillIds?.has(name));
  const studentIds = fixtureData.students.map((student) => student.id);
  const projectIds = fixtureData.projects.map((project) => project.id);
  let importedProjectIds: string[] = [];

  const studentSkillRows = fixtureData.students.flatMap((student) =>
    student.skills.map((skillName, displayOrder) => ({
      studentId: student.id,
      skillId: requiredMapValue(skillIds, skillName),
      displayOrder,
    })),
  );
  const studentAvailabilityRows = fixtureData.students.flatMap((student) =>
    student.availability.map((availabilityValue, displayOrder) => ({
      studentId: student.id,
      availabilityValue,
      displayOrder,
    })),
  );
  const professionalLinkRows = fixtureData.students.flatMap((student) =>
    Object.entries(student.links).map(([linkType, url], displayOrder) => ({
      id: professionalLinkId(student.id, linkType),
      studentId: student.id,
      linkType,
      label: humanizeLabel(linkType),
      url,
      displayOrder,
    })),
  );
  const contributorRows = fixtureData.projects.flatMap((project) =>
    project.contributors.map((contributor, displayOrder) => ({
      projectId: project.id,
      studentId: contributor.student_id,
      role: contributor.role,
      displayOrder,
    })),
  );
  const technologyRows = fixtureData.projects.flatMap((project) =>
    project.technologies.map((technologyName, displayOrder) => ({
      projectId: project.id,
      technologyName,
      displayOrder,
    })),
  );
  const projectAssetRows = fixtureData.projects.flatMap((project) =>
    Object.entries(project.links).map(([assetType, url], displayOrder) => ({
      id: projectAssetId(project.id, assetType),
      projectId: project.id,
      assetType,
      label: humanizeLabel(assetType),
      url,
      displayOrder,
    })),
  );

  await db.transaction(async (tx) => {
    await tx
      .insert(availabilityOptions)
      .values(
        AVAILABILITY_VALUES.map((value, displayOrder) => ({ value, displayOrder })),
      )
      .onConflictDoUpdate({
        target: availabilityOptions.value,
        set: { displayOrder: sql.raw('excluded."display_order"') },
      });

    if (newSkillNames.length > 0) {
      // Legacy exports can add skills to a populated vocabulary with unique sort positions.
      const [{ lastOrder }] = existingSkillIds
        ? await tx.select({ lastOrder: max(skills.displayOrder) }).from(skills)
        : [{ lastOrder: null }];
      const firstOrder = (lastOrder ?? -1) + 1;
      await tx
        .insert(skills)
        .values(
          newSkillNames.map((name, displayOrder) => ({
            id: requiredMapValue(skillIds, name),
            name,
            normalizedName: normalizeSkillName(name),
            displayOrder: firstOrder + displayOrder,
          })),
        )
        .onConflictDoUpdate({
          target: skills.id,
          set: {
            name: sql.raw('excluded."name"'),
            normalizedName: sql.raw('excluded."normalized_name"'),
            displayOrder: sql.raw('excluded."display_order"'),
          },
        });
    }

    if (fixtureData.students.length > 0) {
      const confirmedOn = utcDate(new Date());
      const claimed = sql`EXISTS (SELECT 1 FROM ${legacyStudentImport} WHERE ${legacyStudentImport.studentId} = ${students.id} AND ${legacyStudentImport.ownerUserId} IS NOT NULL)`;
      await tx
        .insert(students)
        .values(
          fixtureData.students.map((student) => ({
            id: student.id,
            name: student.name,
            headline: student.headline,
            program: student.program,
            status: student.status,
            profileStatus: student.profile_status,
            // The fixture asserts current availability when imported (F.13/F.14).
            availabilityState: student.availability.length > 0 ? "active-talent" as const : "showcase-only" as const,
            availabilityLastConfirmed: student.availability.length > 0 ? confirmedOn : null,
          })),
        )
        .onConflictDoUpdate({
          target: students.id,
          set: {
            name: sql.raw('excluded."name"'),
            headline: sql.raw('excluded."headline"'),
            program: sql.raw('excluded."program"'),
            status: sql.raw('excluded."status"'),
            profileStatus: sql`CASE WHEN NOT ${students.publicationManagedLocally} AND ${students.retiredAt} IS NULL THEN excluded.profile_status ELSE ${students.profileStatus} END`,
            // A claimed profile's owner manages availability; the source no longer does.
            availabilityState: sql`CASE WHEN ${claimed} THEN ${students.availabilityState} ELSE excluded.availability_state END`,
            availabilityLastConfirmed: sql`CASE WHEN ${claimed} THEN ${students.availabilityLastConfirmed} ELSE excluded.availability_last_confirmed END`,
          },
        });
    }

    if (fixtureData.projects.length > 0) {
      await tx
        .insert(projects)
        .values(
          fixtureData.projects.map((project) => ({
            id: project.id,
            title: project.title,
            description: project.description,
            domain: project.domain,
            publicationStatus: "published" as const,
          })),
        )
        .onConflictDoUpdate({
          target: projects.id,
          setWhere: eq(projects.origin, "legacy_fixture"),
          set: {
            title: sql.raw('excluded."title"'),
            description: sql.raw('excluded."description"'),
            domain: sql.raw('excluded."domain"'),
          },
        });
    }

    // Lock fixture-owned rows before reconciling children. A colliding student
    // project is never overwritten or stripped of relationships by a reimport.
    const importedRows = projectIds.length ? await tx.select({ id: projects.id }).from(projects)
      .where(and(inArray(projects.id, projectIds), eq(projects.origin, "legacy_fixture"))).for("update") : [];
    importedProjectIds = importedRows.map(({ id }) => id);
    const allowed = new Set(importedProjectIds);
    if (importedProjectIds.length > 0) {
      await tx
        .delete(projectContributors)
        .where(inArray(projectContributors.projectId, importedProjectIds));
      await tx
        .delete(projectTechnologies)
        .where(inArray(projectTechnologies.projectId, importedProjectIds));
      await tx
        .delete(projectAssets)
        .where(inArray(projectAssets.projectId, importedProjectIds));
    }

    if (studentIds.length > 0) {
      await tx
        .delete(studentSkills)
        .where(inArray(studentSkills.studentId, studentIds));
      await tx
        .delete(studentAvailability)
        .where(inArray(studentAvailability.studentId, studentIds));
      await tx
        .delete(professionalLinks)
        .where(inArray(professionalLinks.studentId, studentIds));
    }

    if (studentSkillRows.length > 0) {
      await tx.insert(studentSkills).values(studentSkillRows);
    }
    if (studentAvailabilityRows.length > 0) {
      await tx.insert(studentAvailability).values(studentAvailabilityRows);
    }
    if (professionalLinkRows.length > 0) {
      await tx.insert(professionalLinks).values(professionalLinkRows);
    }
    if (contributorRows.some(row => allowed.has(row.projectId))) {
      await tx.insert(projectContributors).values(contributorRows.filter(row => allowed.has(row.projectId)));
    }
    if (technologyRows.some(row => allowed.has(row.projectId))) {
      await tx.insert(projectTechnologies).values(technologyRows.filter(row => allowed.has(row.projectId)));
    }
    if (projectAssetRows.some(row => allowed.has(row.projectId))) {
      await tx.insert(projectAssets).values(projectAssetRows.filter(row => allowed.has(row.projectId)));
    }
  });

  return {
    students: fixtureData.students.length,
    skills: fixtureData.skills.length,
    studentSkills: studentSkillRows.length,
    availabilityOptions: AVAILABILITY_VALUES.length,
    studentAvailability: studentAvailabilityRows.length,
    professionalLinks: professionalLinkRows.length,
    projects: importedProjectIds.length,
    projectContributors: contributorRows.filter(row => importedProjectIds.includes(row.projectId)).length,
    projectTechnologies: technologyRows.filter(row => importedProjectIds.includes(row.projectId)).length,
    projectAssets: projectAssetRows.filter(row => importedProjectIds.includes(row.projectId)).length,
  };
}

function requiredMapValue(map: ReadonlyMap<string, string>, key: string) {
  const value = map.get(key);
  if (!value) {
    throw new Error(`Validated fixture value is missing from lookup: ${key}`);
  }
  return value;
}

function humanizeLabel(value: string) {
  return value
    .replaceAll(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}
