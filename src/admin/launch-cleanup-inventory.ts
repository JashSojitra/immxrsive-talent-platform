import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { gradingIdentities } from "@/fixtures/grading-identities";
import fixtureStudents from "../../data/fixtures/students.json";
import fixtureProjects from "../../data/fixtures/projects.json";
import { cleanupSuggestion, type CleanupCandidate, type CleanupKind } from "./launch-cleanup-policy";

type InventoryRow = {
  kind: Exclude<CleanupKind, "feature">;
  id: string;
  title: string;
  status: string;
  created: string | null;
  creator: string | null;
  linked: boolean;
  staffUI: boolean;
  revision: string;
  fixtureHint: string | null;
  previous: Record<string, unknown>;
};

const mappedKinds = { legacy: "students", project: "projects", company: "companies", collaboration: "collaborations" } as const;
const studentFixtures = new Set(fixtureStudents.map(row => row.id));
const projectFixtures = new Set(fixtureProjects.map(row => row.id));

export async function cleanupInventory(db: Pick<Database, "execute">) {
  // Old imported students have no creation metadata. For partner records, the first
  // version-one save event provides creation provenance when the normal UI was used.
  const rows = await db.execute<InventoryRow>(sql`
    WITH created AS (
      SELECT DISTINCT ON (action, subject_id) action, subject_id, actor_user_id, created_at
      FROM partner_events
      WHERE action IN ('company_saved', 'collaboration_saved') AND snapshot->>'version' = '1'
      ORDER BY action, subject_id, created_at, id
    )
    SELECT 'legacy' AS kind, s.id, s.name AS title,
      CASE WHEN s.retired_at IS NOT NULL THEN 'retired (public credit)' ELSE s.profile_status::text END AS status,
      NULL::text AS created, NULL::text AS creator, l.owner_user_id IS NOT NULL AS linked,
      false AS "staffUI", s.xmin::text AS revision,
      jsonb_build_object('status', s.profile_status, 'retiredAt', s.retired_at,
        'publicCredit', s.retired_with_public_credit, 'managed', s.publication_managed_locally) AS previous, NULL::text AS "fixtureHint"
    FROM students s LEFT JOIN legacy_student_import l ON l.student_id = s.id
    WHERE s.merged_into_id IS NULL AND (s.profile_status = 'published' OR s.retired_with_public_credit)
    UNION ALL
    SELECT 'profile', p.id::text, u.name, CASE WHEN p.retired_at IS NOT NULL THEN 'retired (public credit)' ELSE p.publication_status::text END,
      p.created_at::text, u.name, true, false, p.xmin::text,
      jsonb_build_object('status', p.publication_status, 'retiredAt', p.retired_at, 'publicCredit', p.retired_with_public_credit), NULL::text
    FROM student_profiles p JOIN auth_users u ON u.id = p.owner_user_id
    WHERE p.publication_status = 'published' OR p.retired_with_public_credit
    UNION ALL
    SELECT 'project', p.id, p.title, p.publication_status::text, p.created_at::text, coalesce(u.name, student_creator.name),
      p.maintainer_user_id IS NOT NULL, d.created_by IS NOT NULL, p.xmin::text,
      jsonb_build_object('status', p.publication_status, 'featured', p.showcase_featured,
        'adminFeatured', d.content->'featured', 'lifecycle', d.lifecycle,
        'studioRevision', studio.xmin::text), NULL::text
    FROM projects p LEFT JOIN admin_project_details d ON d.project_id = p.id
    LEFT JOIN studio_submissions studio ON studio.project_id = p.id AND studio.published
      AND studio.accepted_project_version = p.version AND studio.accepted_by = p.maintainer_user_id
    LEFT JOIN auth_users u ON u.id = d.created_by
    LEFT JOIN LATERAL (
      SELECT creator.name FROM project_memberships m
      JOIN student_profiles sp ON sp.id = m.profile_id AND sp.owner_user_id = m.invited_by_user_id
      JOIN auth_users creator ON creator.id = m.invited_by_user_id
      WHERE p.origin = 'student' AND m.project_id = p.id
      ORDER BY m.created_at, m.id LIMIT 1
    ) student_creator ON true
    WHERE p.publication_status = 'published' OR d.lifecycle = 'published'
    UNION ALL
    SELECT 'company', c.id::text, c.content->>'name', c.status, e.created_at::text, u.name,
      false, e.actor_user_id IS NOT NULL, c.xmin::text, jsonb_build_object('status', c.status),
      CASE WHEN c.normalized_domain LIKE '%.example.test' THEN 'Reserved fixture website' END
    FROM partner_companies c LEFT JOIN created e ON e.action = 'company_saved' AND e.subject_id = c.id::text
    LEFT JOIN auth_users u ON u.id = e.actor_user_id
    WHERE c.status = 'published'
    UNION ALL
    SELECT 'collaboration', c.id::text, c.content->>'title', concat(c.content->>'status', ' · ', c.content->>'visibility'),
      e.created_at::text, u.name, false, e.actor_user_id IS NOT NULL, c.xmin::text,
      jsonb_build_object('status', c.content->>'visibility'), NULL::text
    FROM partner_collaborations c JOIN partner_companies co ON co.id = c.company_id
    LEFT JOIN created e ON e.action = 'collaboration_saved' AND e.subject_id = c.id::text
    LEFT JOIN auth_users u ON u.id = e.actor_user_id
    WHERE co.status = 'published' AND c.content->>'visibility' IN ('public', 'limited')
    UNION ALL
    SELECT 'article', a.id::text, a.title, a.status::text, a.created_at::text, u.name,
      (a.student_profile_id IS NOT NULL OR fp.profile_id IS NOT NULL OR EXISTS (
        SELECT 1 FROM article_students t LEFT JOIN featured_people f ON f.id = t.featured_person_id
        WHERE t.article_id = a.id AND coalesce(t.profile_id, f.profile_id) IS NOT NULL
      )), true, a.xmin::text, jsonb_build_object('status', a.status), NULL::text
    FROM articles a JOIN auth_users u ON u.id = a.created_by
    LEFT JOIN featured_people fp ON fp.id = a.featured_person_id
    WHERE a.status = 'published'
    ORDER BY kind, title, id
  `);
  return rows;
}

export async function cleanupCandidates(db: Pick<Database, "execute">, rows: InventoryRow[]): Promise<CleanupCandidate[]> {
  const [mapped, seed] = await Promise.all([
    db.execute<{ entity_type: keyof typeof gradingIdentities; legacy_id: string; internal_id: string }>(sql`
      SELECT entity_type, legacy_id, internal_id FROM legacy_identity_map
    `),
    db.execute<{ id: string }>(sql`
      SELECT snapshot->>'collaborationId' AS id FROM partner_events WHERE action = 'r4_fixture_seed'
    `),
  ]);
  const grading = new Set(mapped.filter(row => gradingIdentities[row.entity_type].includes(row.legacy_id))
    .map(row => `${row.entity_type}:${row.internal_id}`));
  const seededCollaborations = new Set(seed.map(row => row.id));
  return rows.map(row => {
    const fixture = row.kind in mappedKinds && grading.has(`${mappedKinds[row.kind as keyof typeof mappedKinds]}:${row.id}`)
      ? "Grading fixture identity"
      : (row.kind === "legacy" && studentFixtures.has(row.id)) || (row.kind === "project" && projectFixtures.has(row.id))
        ? "Directory fixture ID"
        : row.kind === "collaboration" && seededCollaborations.has(row.id) ? "Collaboration seed audit" : row.fixtureHint;
    const createdAt = row.created ? new Date(row.created).toISOString() : null;
    return {
      key: `${row.kind}:${row.id}`, kind: row.kind, title: row.title, status: row.status,
      createdAt, creator: row.creator, linked: row.linked,
      ...cleanupSuggestion({ student: row.kind === "legacy" || row.kind === "profile",
        linked: row.linked, staffUI: row.staffUI, createdAt, title: row.title, fixture }),
    };
  });
}
