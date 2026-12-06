import { safeEvidenceUrl } from "./evidence-url";
import { withoutPublicContacts } from "@/lib/public-contact";
import { and, asc, count, eq, inArray, ne, or, sql, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { adminProjectDetails, projects, projectTechnologies } from "@/db/schema";
import { DIRECTORY_PAGE_SIZE, directoryPageCount } from "@/lib/directory-pagination";
import { escapeLikeLiteral } from "@/validation/talent-query";
import { queryProjectScreenshots } from "./screenshot-queries";

const publicProjectVisibility = and(isNull(projects.deletedAt), eq(projects.publicationStatus, "published"),
  or(ne(projects.managementMode, "ADMIN_MANAGED"), eq(adminProjectDetails.lifecycle, "published")));

function directoryThumbnails(screenshots: Awaited<ReturnType<typeof queryProjectScreenshots>>, projectId: string) {
  const screenshot = screenshots.find(row => row.projectId === projectId);
  return screenshot ? [{ url: `${screenshot.url}?variant=directory`, alt: screenshot.altText }] : [];
}

// Both the full index and bounded featured index use the same public fields and gates.
const isFeatured = sql<boolean>`CASE WHEN ${projects.managementMode} = 'ADMIN_MANAGED'
  THEN coalesce(${adminProjectDetails.content}->'featured' = 'true'::jsonb, false)
  ELSE ${projects.showcaseFeatured} END`;
const featuredDisplayOrder = sql<number>`CASE WHEN ${projects.managementMode} = 'ADMIN_MANAGED'
  THEN coalesce((${adminProjectDetails.content}->>'displayOrder')::integer, 0)
  ELSE ${projects.showcaseDisplayOrder} END`;

/** Showcase footage and QR code a staff-managed project supplies; only safe HTTPS addresses are passed on. */
function showcasePreview(presentation: { previewVideoUrl?: string; qrImageUrl?: string; qrCaption?: string; summary?: string } | null) {
  const videoUrl = presentation?.previewVideoUrl ? safeEvidenceUrl(presentation.previewVideoUrl) : null;
  const qrUrl = presentation?.qrImageUrl ? safeEvidenceUrl(presentation.qrImageUrl) : null;
  return { videoUrl, qrUrl, qrCaption: qrUrl ? presentation?.qrCaption?.trim() || "Scan to try it on your phone" : "", summary: presentation?.summary?.trim() || "" };
}

export async function listPublicProjects(db: Pick<Database, "select">, { featuredLimit }: { featuredLimit?: number } = {}) {
  const rowsQuery = db.select({
    id: projects.id, title: projects.title, description: projects.description, domain: projects.domain,
    managementMode: projects.managementMode, status: projects.projectStatus,
    featured: isFeatured, displayOrder: featuredDisplayOrder, presentation: adminProjectDetails.content,
  }).from(projects).leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id));
  const directoryOrder = [asc(projects.title), asc(projects.id)];
  const rows = await (featuredLimit === undefined
    ? rowsQuery.where(publicProjectVisibility).orderBy(...directoryOrder)
    : rowsQuery.where(and(publicProjectVisibility, isFeatured)).orderBy(asc(featuredDisplayOrder), ...directoryOrder).limit(featuredLimit));
  if (!rows.length) return [];

  const ids = rows.map(row => row.id);
  const [technologies, screenshots] = await Promise.all([
    db.select({ projectId: projectTechnologies.projectId, name: projectTechnologies.technologyName })
      .from(projectTechnologies).where(inArray(projectTechnologies.projectId, ids))
      .orderBy(asc(projectTechnologies.displayOrder)),
    queryProjectScreenshots(db, ids),
  ]);
  const technologyIndex = new Map<string, string[]>();
  for (const tech of technologies) {
    const names = technologyIndex.get(tech.projectId) ?? [];
    names.push(tech.name);
    technologyIndex.set(tech.projectId, names);
  }
  return withoutPublicContacts(rows.map(({ presentation, ...row }) => ({ ...row,
    media: directoryThumbnails(screenshots, row.id),
    technologies: row.managementMode === "ADMIN_MANAGED" ? presentation?.technologies ?? [] : technologyIndex.get(row.id) ?? [],
    preview: showcasePreview(presentation),
  })));
}
export type PublicProjectListItem = Awaited<ReturnType<typeof listPublicProjects>>[number];

/** Only published rows from listPublicProjects are eligible. Ties retain directory order. */
export function featuredProjects(rows: PublicProjectListItem[]) {
  return rows.filter(project => project.featured).sort((a, b) => a.displayOrder - b.displayOrder);
}

export async function queryPublicProjectDirectory(
  db: Pick<Database, "select" | "selectDistinct">,
  filters: { q: string; domain: string; managed: string; page: number },
) {
  const adminManaged = eq(projects.managementMode, "ADMIN_MANAGED");
  const technologies = sql<string[]>`CASE WHEN ${adminManaged}
    THEN coalesce(${adminProjectDetails.content}->'technologies', '[]'::jsonb)
    ELSE coalesce((
      SELECT jsonb_agg(${projectTechnologies.technologyName} ORDER BY ${projectTechnologies.displayOrder})
      FROM ${projectTechnologies} WHERE ${projectTechnologies.projectId} = ${projects.id}
    ), '[]'::jsonb) END`;
  const conditions = and(
    publicProjectVisibility,
    filters.domain ? eq(projects.domain, filters.domain) : undefined,
    filters.managed ? sql`${projects.managementMode}::text = ${filters.managed}` : undefined,
    filters.q ? sql`concat_ws(' ', ${projects.title}, ${projects.description},
      array_to_string(ARRAY(SELECT jsonb_array_elements_text(${technologies})), ' '))
      ILIKE ${`%${escapeLikeLiteral(filters.q)}%`} ESCAPE '!'` : undefined,
  );
  const [[{ total }], domainRows] = await Promise.all([
    db.select({ total: count() }).from(projects)
      .leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id)).where(conditions),
    db.selectDistinct({ domain: projects.domain }).from(projects)
      .leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id))
      .where(publicProjectVisibility).orderBy(asc(projects.domain)),
  ]);
  const page = Math.min(filters.page, directoryPageCount(total));
  const rows = await db.select({
    id: projects.id, title: projects.title, description: projects.description, domain: projects.domain,
    managementMode: projects.managementMode, status: projects.projectStatus,
    technologies: technologies.as("technologies"),
  }).from(projects).leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id))
    .where(conditions).orderBy(asc(projects.title), asc(projects.id))
    .limit(DIRECTORY_PAGE_SIZE).offset((page - 1) * DIRECTORY_PAGE_SIZE);
  const screenshots = await queryProjectScreenshots(db, rows.map(row => row.id));
  return withoutPublicContacts({
    items: rows.map(row => ({ ...row, media: directoryThumbnails(screenshots, row.id) })),
    total,
    page,
    domains: domainRows.map(row => row.domain).filter(Boolean),
  });
}
