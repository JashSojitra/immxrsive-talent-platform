import { availabilityLabels, availabilityStates, publicAvailabilityState, utcDate, type AvailabilityState, type PublicAvailabilityState } from "@/profile/availability";
import { DIRECTORY_PAGE_SIZE } from "@/lib/directory-pagination";
import { withoutPublicContacts } from "@/lib/public-contact";
import {
  and,
  asc,
  countDistinct,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import type { Database } from "@/db/client";
import { queryFeaturedProjectCounts } from "@/projects/public-evidence";
import {
  availabilityOptions,
  authUsers,
  projectContributors,
  projects,
  skills,
  studentAvailability,
  studentProfileAvailability,
  studentProfiles,
  studentProfileSkills,
  studentSkills,
  students,
} from "@/db/schema";
import {
  escapeLikeLiteral,
  TALENT_STATUS_VALUES,
  type TalentQuery,
} from "@/validation/talent-query";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterMetadata {
  availabilityState: FilterOption[];
  skills: FilterOption[];
  availability: FilterOption[];
  status: FilterOption[];
}

export interface TalentDirectoryItem {
  id: string;
  avatarMediaId?: string | null;
  name: string;
  headline: string;
  status: "current" | "alumni";
  availabilityState: PublicAvailabilityState;
  skills: string[];
  availability?: Array<"internship" | "full-time" | "contract">;
  projectEvidenceCount: number;
}

export interface TalentDirectoryResponse {
  items: TalentDirectoryItem[];
  count: number;
  page: number;
  filters: {
    availabilityState?: AvailabilityState[];
    q: string;
    skill: string[];
    availability: Array<"internship" | "full-time" | "contract">;
    status: Array<"current" | "alumni">;
  };
}

export async function getFilterMetadata(db: Database): Promise<FilterMetadata> {
  const [skillRows, availabilityRows] = await Promise.all([
    db
      .select({ value: skills.name, label: skills.name })
      .from(skills)
      .orderBy(asc(skills.displayOrder), asc(skills.name)),
    db
      .select({ value: availabilityOptions.value })
      .from(availabilityOptions)
      .orderBy(asc(availabilityOptions.displayOrder), asc(availabilityOptions.value)),
  ]);

  return {
    availabilityState: availabilityStates.map(value => ({ value, label: availabilityLabels[value] })),
    skills: withoutPublicContacts(skillRows),
    availability: availabilityRows.map(({ value }) => ({
      value,
      label: labelForValue(value),
    })),
    status: TALENT_STATUS_VALUES.map((value) => ({
      value,
      label: labelForValue(value),
    })),
  };
}

export async function queryTalentDirectory(
  db: Database,
  query: TalentQuery,
): Promise<TalentDirectoryResponse> {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - 365);
  const dateRange = [utcDate(cutoff), utcDate(now)] as const;
  const legacy = talentConditions(query, dateRange, false);
  const selfService = talentConditions(query, dateRange, true);

  // Select one globally ordered page before loading any card relationships.
  const rows = await db.execute<{
    id: string | null; source: "legacy" | "self-service" | null; total: number; page: number;
  }>(sql`
    WITH candidates AS (
      SELECT ${students.id}::text AS id, lower(${students.name}) AS sort_name, 'legacy' AS source
      FROM ${students} WHERE ${legacy}
      UNION ALL
      SELECT ${studentProfiles.id}::text, lower(${authUsers.name}), 'self-service'
      FROM ${studentProfiles} INNER JOIN ${authUsers} ON ${authUsers.id} = ${studentProfiles.ownerUserId}
      WHERE ${selfService}
    ), totals AS (
      SELECT count(*)::int AS total,
        least(${query.page ?? 1}::bigint, greatest(1, ceil(count(*)::numeric / ${DIRECTORY_PAGE_SIZE})))::int AS page
      FROM candidates
    )
    SELECT selected.id, selected.source, totals.total, totals.page
    FROM totals LEFT JOIN LATERAL (
      SELECT * FROM candidates ORDER BY sort_name, id, source
      LIMIT ${DIRECTORY_PAGE_SIZE}
      OFFSET (SELECT (page::bigint - 1) * ${DIRECTORY_PAGE_SIZE} FROM totals)
    ) AS selected ON true
    ORDER BY selected.sort_name, selected.id, selected.source
  `);
  const idsFor = (source: "legacy" | "self-service") =>
    rows.flatMap(row => row.source === source && row.id !== null ? [row.id] : []);
  const [legacyItems, selfServiceItems] = await Promise.all([
    queryLegacyTalentDirectory(db, idsFor("legacy"), now, legacy),
    querySelfServiceTalentDirectory(db, idsFor("self-service"), now, selfService),
  ]);
  const legacyById = new Map(legacyItems.map(item => [item.id, item]));
  const selfServiceById = new Map(selfServiceItems.map(item => [item.id, item]));
  const items = rows.flatMap(({ id, source }) => {
    const item = id && (source === "legacy" ? legacyById : selfServiceById).get(id);
    return item ? [item] : [];
  });
  return withoutPublicContacts(responseEnvelope(items, query, rows[0]?.total ?? 0, rows[0]?.page ?? 1));
}

function talentConditions(query: TalentQuery, dateRange: readonly [string, string], selfService: boolean) {
  const name = selfService ? authUsers.name : students.name;
  const headline = selfService ? studentProfiles.headline : students.headline;
  const status = selfService ? studentProfiles.studentStatus : students.status;
  const state = selfService ? studentProfiles.availabilityState : students.availabilityState;
  const confirmed = selfService ? studentProfiles.availabilityLastConfirmed : students.availabilityLastConfirmed;
  const skillTable = selfService ? studentProfileSkills : studentSkills;
  const skillOwner = selfService ? studentProfileSkills.profileId : studentSkills.studentId;
  const availabilityTable = selfService ? studentProfileAvailability : studentAvailability;
  const availabilityOwner = selfService ? studentProfileAvailability.profileId : studentAvailability.studentId;
  const owner = selfService ? studentProfiles.id : students.id;
  const active = sql`(${state} = 'active-talent' AND ${confirmed} BETWEEN ${dateRange[0]} AND ${dateRange[1]})`;
  const conditions: SQL[] = selfService
    ? [eq(studentProfiles.publicationStatus, "published"), isNotNull(studentProfiles.studentStatus)]
    : [eq(students.profileStatus, "published")];
  const hasSkill = (match: SQL) => sql`EXISTS (
    SELECT 1 FROM ${skillTable} INNER JOIN ${skills} ON ${skills.id} = ${skillTable.skillId}
    WHERE ${skillOwner} = ${owner} AND ${match}
  )`;

  for (const group of query.searchGroups) {
    const matches = or(...group.map(term => {
      const pattern = `%${escapeLikeLiteral(term)}%`;
      return or(sql`${name} ILIKE ${pattern} ESCAPE '!'`,
        sql`${headline} ILIKE ${pattern} ESCAPE '!'`,
        hasSkill(sql`${skills.name} ILIKE ${pattern} ESCAPE '!'`));
    }));
    if (matches) conditions.push(matches);
  }
  for (const skill of query.skills) conditions.push(hasSkill(eq(skills.name, skill)));
  if (query.status.length) conditions.push(inArray(status, query.status));
  if (query.availabilityState?.length) {
    const matches = or(...query.availabilityState.map(value =>
      value === "active-talent" ? active : eq(state, value)));
    if (matches) conditions.push(matches);
  }
  if (query.availability.length) {
    conditions.push(active);
    if (selfService) conditions.push(eq(studentProfiles.showAvailability, true));
    conditions.push(sql`EXISTS (
      SELECT 1 FROM ${availabilityTable}
      WHERE ${availabilityOwner} = ${owner}
        AND ${inArray(availabilityTable.availabilityValue, query.availability)}
    )`);
  }
  return and(...conditions)!;
}

async function queryLegacyTalentDirectory(db: Database, ids: string[], now: Date, conditions: SQL) {
  if (!ids.length) return [];
  const studentRows = await db
    .select({
      id: students.id,
      name: students.name,
      headline: students.headline,
      status: students.status,
      availabilityState: students.availabilityState,
      availabilityLastConfirmed: students.availabilityLastConfirmed,
    })
    .from(students)
    .where(and(inArray(students.id, ids), conditions));

  if (studentRows.length === 0) {
    return [];
  }

  const studentIds = studentRows.map((student) => student.id);
  const [skillRows, availabilityRows, projectCountRows] = await Promise.all([
    db
      .select({ studentId: studentSkills.studentId, name: skills.name })
      .from(studentSkills)
      .innerJoin(skills, eq(skills.id, studentSkills.skillId))
      .where(inArray(studentSkills.studentId, studentIds))
      .orderBy(
        asc(studentSkills.studentId),
        asc(studentSkills.displayOrder),
        asc(skills.name),
      ),
    db
      .select({
        studentId: studentAvailability.studentId,
        value: studentAvailability.availabilityValue,
      })
      .from(studentAvailability)
      .where(inArray(studentAvailability.studentId, studentIds))
      .orderBy(
        asc(studentAvailability.studentId),
        asc(studentAvailability.displayOrder),
        asc(studentAvailability.availabilityValue),
      ),
    db
      .select({
        studentId: projectContributors.studentId,
        count: countDistinct(projectContributors.projectId).mapWith(Number),
      })
      .from(projectContributors)
      .innerJoin(projects, eq(projects.id, projectContributors.projectId))
      .where(and(inArray(projectContributors.studentId, studentIds), isNull(projects.deletedAt), eq(projects.publicationStatus, "published")))
      .groupBy(projectContributors.studentId),
  ]);

  const skillsByStudent = groupValues(skillRows, "name");
  const availabilityByStudent = groupValues(availabilityRows, "value");
  const projectCounts = new Map(
    projectCountRows.map((row) => [row.studentId, row.count]),
  );

  return studentRows.map(({ availabilityState, availabilityLastConfirmed, ...student }) => {
    const state = publicAvailabilityState(availabilityState, availabilityLastConfirmed, now);
    return {
      ...student,
      availabilityState: state,
      skills: skillsByStudent.get(student.id) ?? [],
      ...(state === "active-talent" ? { availability: availabilityByStudent.get(student.id) ?? [] } : {}),
      projectEvidenceCount: projectCounts.get(student.id) ?? 0,
    };
  });
}

async function querySelfServiceTalentDirectory(
  db: Database,
  ids: string[],
  now: Date,
  conditions: SQL,
): Promise<TalentDirectoryItem[]> {
  if (!ids.length) return [];
  const rows = await db.select({
    id: studentProfiles.id,
    name: authUsers.name,
    avatarMediaId: studentProfiles.avatarMediaId,
    headline: studentProfiles.headline,
    status: studentProfiles.studentStatus,
    showAvailability: studentProfiles.showAvailability,
    availabilityState: studentProfiles.availabilityState,
    availabilityLastConfirmed: studentProfiles.availabilityLastConfirmed,
  }).from(studentProfiles)
    .innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
    .where(and(inArray(studentProfiles.id, ids), conditions));
  const publishableRows = rows.filter((row): row is typeof row & {
    status: "current" | "alumni";
  } => row.status !== null);
  if (publishableRows.length === 0) return [];

  const profileIds = publishableRows.map(({ id }) => id);
  const [skillRows, availabilityRows, projectCountRows] = await Promise.all([
    db.select({ profileId: studentProfileSkills.profileId, name: skills.name })
      .from(studentProfileSkills)
      .innerJoin(skills, eq(skills.id, studentProfileSkills.skillId))
      .where(inArray(studentProfileSkills.profileId, profileIds))
      .orderBy(asc(studentProfileSkills.displayOrder), asc(skills.name)),
    db.select({
      profileId: studentProfileAvailability.profileId,
      value: studentProfileAvailability.availabilityValue,
    }).from(studentProfileAvailability)
      .where(inArray(studentProfileAvailability.profileId, profileIds))
      .orderBy(asc(studentProfileAvailability.displayOrder)),
    queryFeaturedProjectCounts(db, profileIds),
  ]);
  const skillsByProfile = groupValuesByKey(skillRows, "profileId", "name");
  const availabilityByProfile = groupValuesByKey(availabilityRows, "profileId", "value");
  const projectCounts = new Map(projectCountRows.map(row => [row.profileId, row.count]));

  return publishableRows.map((profile) => {
    const profileSkills = skillsByProfile.get(profile.id) ?? [];
    const state = publicAvailabilityState(profile.availabilityState, profile.availabilityLastConfirmed, now);
    const publicAvailability = profile.showAvailability && state === "active-talent"
      ? availabilityByProfile.get(profile.id) ?? []
      : undefined;
    return {
      id: profile.id,
      name: profile.name,
      avatarMediaId: profile.avatarMediaId,
      headline: profile.headline,
      status: profile.status,
      availabilityState: state,
      skills: profileSkills,
      ...(publicAvailability ? { availability: publicAvailability } : {}),
      projectEvidenceCount: projectCounts.get(profile.id) ?? 0,
    };
  });
}

function responseEnvelope(
  items: TalentDirectoryItem[],
  query: TalentQuery,
  count: number,
  page: number,
): TalentDirectoryResponse {
  return {
    items,
    count,
    page,
    filters: {
      ...(query.availabilityState?.length ? { availabilityState: query.availabilityState } : {}),
      q: query.q,
      skill: query.skills,
      availability: query.availability,
      status: query.status,
    },
  };
}

function groupValues<T extends { studentId: string }, K extends keyof T>(
  rows: T[],
  valueKey: K,
) {
  const values = new Map<string, Array<T[K]>>();
  for (const row of rows) {
    const studentValues = values.get(row.studentId) ?? [];
    studentValues.push(row[valueKey]);
    values.set(row.studentId, studentValues);
  }
  return values;
}

function groupValuesByKey<
  T extends Record<K, string>,
  K extends keyof T,
  V extends keyof T,
>(rows: T[], key: K, value: V) {
  const values = new Map<string, Array<T[V]>>();
  for (const row of rows) {
    const current = values.get(row[key]) ?? [];
    current.push(row[value]);
    values.set(row[key], current);
  }
  return values;
}

function labelForValue(value: string) {
  return value
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Count public portfolios without fetching directory cards or project evidence. */
export async function countPublishedTalent(db: Pick<Database, "execute">) {
  const [row] = await db.execute<{ total: string }>(sql`SELECT (SELECT count(*) FROM ${students} WHERE ${students.profileStatus} = 'published') + (SELECT count(*) FROM ${studentProfiles} WHERE ${studentProfiles.publicationStatus} = 'published' AND ${studentProfiles.studentStatus} IS NOT NULL) AS total`);
  return Number(row.total);
}
