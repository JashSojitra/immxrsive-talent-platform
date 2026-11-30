import { withoutPublicContacts } from "@/lib/public-contact";
import { and, asc, count, eq, ne, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { adminProjectDetails, projects, projectTechnologies } from "@/db/schema";
import { DIRECTORY_PAGE_SIZE, directoryPageCount } from "@/lib/directory-pagination";
import { escapeLikeLiteral } from "@/validation/talent-query";
import { queryProjectScreenshots } from "./screenshot-queries";

const publicProjectVisibility = and(eq(projects.publicationStatus, "published"),
  or(ne(projects.managementMode, "ADMIN_MANAGED"), eq(adminProjectDetails.lifecycle, "published")));

function directoryThumbnails(screenshots: Awaited<ReturnType<typeof queryProjectScreenshots>>, projectId: string) {
  const screenshot = screenshots.find(row => row.projectId === projectId);
  return screenshot ? [{ url: `${screenshot.url}?variant=directory`, alt: screenshot.altText }] : [];
}

// Public index uses the same publication/lifecycle gates as public project detail.
export async function listPublicProjects(db: Pick<Database, "select">) {
  const [rows, technologies] = await Promise.all([
    db.select({ id: projects.id, title: projects.title, description: projects.description, domain: projects.domain, managementMode: projects.managementMode, status: projects.projectStatus, featured: projects.showcaseFeatured, displayOrder: projects.showcaseDisplayOrder, presentation: adminProjectDetails.content })
    .from(projects).leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id))
    .where(publicProjectVisibility)
    .orderBy(asc(projects.title), asc(projects.id)),
    db.select({ projectId: projectTechnologies.projectId, name: projectTechnologies.technologyName }).from(projectTechnologies)
    .innerJoin(projects, eq(projects.id, projectTechnologies.projectId))
    .leftJoin(adminProjectDetails, eq(adminProjectDetails.projectId, projects.id))
    .where(publicProjectVisibility)
    .orderBy(asc(projectTechnologies.displayOrder)),
  ]);
  const technologyIndex = new Map<string, string[]>();
  for (const tech of technologies) {
    const names = technologyIndex.get(tech.projectId) ?? [];
    names.push(tech.name);
    technologyIndex.set(tech.projectId, names);
  }
  const screenshots = await queryProjectScreenshots(db, rows.map(r => r.id));
  return withoutPublicContacts(rows.map(({ presentation, ...row }) => ({ ...row,
    featured: row.managementMode === "ADMIN_MANAGED" ? presentation?.featured === true : row.featured,
    displayOrder: row.managementMode === "ADMIN_MANAGED" ? presentation?.displayOrder ?? 0 : row.displayOrder,
    media: directoryThumbnails(screenshots, row.id), technologies: row.managementMode === "ADMIN_MANAGED" ? presentation?.technologies ?? [] : technologyIndex.get(row.id) ?? [] })));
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
