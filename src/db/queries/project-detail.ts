import { safeEvidenceUrl } from "@/projects/evidence-url";
import { queryAdminPublicProject } from "@/admin/public";
import { queryProjectScreenshots } from "@/projects/screenshot-queries";
import { withoutPublicContacts } from "@/lib/public-contact";
import { queryDemoPresentation, type DemoPresentation } from "@/projects/demo-presentation";
import { and, asc, eq, or, isNull } from "drizzle-orm";

import type { Database } from "@/db/client";
import { queryAccountContributors, queryStructuredProjectAssets, publicAssets } from "@/projects/public-evidence";
import {
  projectAssets,
  projectContributors,
  projects,
  projectTechnologies,
  students,
} from "@/db/schema";

export interface PublicProjectContributor {
  studentId: string;
  name: string;
  headline: string;
  role: string;
  profileUrl: string;
  statement?: string;
}

export interface PublicProjectAsset {
  altText?: string;
  type: string;
  label: string;
  url: string;
}

export interface PublicProjectDetail {
  screenshots?: import("@/projects/screenshots-policy").Screenshot[];
  id: string;
  title: string;
  description: string;
  domain: string;
  technologies: string[];
  contributors: PublicProjectContributor[];
  assets: PublicProjectAsset[];
  projectDate?: string | null;
  projectStatus?: string;
  managementMode?: "ADMIN_MANAGED";
  adminPresentation?: import("@/admin/public").PublicAdminPresentation;
  /** How the demo is presented and whether staff enabled the full player for its URL. */
  demo?: DemoPresentation;
}

/** Hide the dormant launch target while retaining independent evidence. */
export function hideRetiredDemo(project: PublicProjectDetail): PublicProjectDetail {
  if (!project.demo?.availability || project.demo.availability === "available") return project;
  const oldUrls = new Set([
    ...project.assets.filter(asset => asset.type === "playable").map(asset => asset.url),
    project.adminPresentation?.liveUrl,
  ].flatMap(url => url ? [safeEvidenceUrl(url) ?? url] : []));
  return {
    ...project,
    assets: project.assets.filter(asset => asset.type !== "playable" && !oldUrls.has(safeEvidenceUrl(asset.url) ?? asset.url)),
    ...(project.adminPresentation ? { adminPresentation: {
      ...project.adminPresentation,
      liveUrl: "",
      fallbackUrl: oldUrls.has(safeEvidenceUrl(project.adminPresentation.fallbackUrl) ?? project.adminPresentation.fallbackUrl) ? "" : project.adminPresentation.fallbackUrl,
      videoUrl: oldUrls.has(safeEvidenceUrl(project.adminPresentation.videoUrl) ?? project.adminPresentation.videoUrl) ? "" : project.adminPresentation.videoUrl,
    } } : {}),
  };
}

export async function queryPublicProject(
  db: Database,
  projectId: string,
): Promise<PublicProjectDetail | null> {
  return withoutPublicContacts(await queryProjectPresentation(db, projectId, true));
}

// Internal projection for guarded maintainer preview. Public callers always use
// queryPublicProject; no URL/query-string parameter controls this flag.
export async function queryProjectPresentation(db: Database, projectId: string, requirePublished: boolean): Promise<PublicProjectDetail | null> {
  const [project] = await db
    .select({
      id: projects.id,
      title: projects.title,
      description: projects.description,
      domain: projects.domain,
      origin: projects.origin,
      projectDate: projects.projectDate,
      projectStatus: projects.projectStatus,
    })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt), requirePublished ? eq(projects.publicationStatus, "published") : undefined))
    .limit(1);

  if (!project) return null;
  if (project.origin === "admin") {
    const admin = await queryAdminPublicProject(db, projectId);
    const liveUrl = admin?.adminPresentation?.liveUrl;
    return admin && hideRetiredDemo({ ...admin, demo: await queryDemoPresentation(db, projectId, liveUrl ? [{ type: "playable", url: liveUrl }] : []) });
  }

  const [technologyRows, contributorRows, assetRows, accountRows, structuredAssets, screenshots] = await Promise.all([
    db
      .select({ name: projectTechnologies.technologyName })
      .from(projectTechnologies)
      .where(eq(projectTechnologies.projectId, projectId))
      .orderBy(
        asc(projectTechnologies.displayOrder),
        asc(projectTechnologies.technologyName),
      ),
    db
      .select({
        studentId: projectContributors.studentId,
        role: projectContributors.role,
        name: students.name,
        headline: students.headline,
        status: students.profileStatus,
      })
      .from(projectContributors)
      .innerJoin(students, eq(students.id, projectContributors.studentId))
      .where(and(
        eq(projectContributors.projectId, projectId),
        or(eq(students.profileStatus, "published"), eq(students.retiredWithPublicCredit, true)),
      ))
      .orderBy(
        asc(projectContributors.displayOrder),
        asc(projectContributors.studentId),
      ),
    db
      .select({
        type: projectAssets.assetType,
        label: projectAssets.label,
        url: projectAssets.url,
      })
      .from(projectAssets)
      .where(eq(projectAssets.projectId, projectId))
      .orderBy(asc(projectAssets.displayOrder), asc(projectAssets.id)),
    queryAccountContributors(db, projectId),
    queryStructuredProjectAssets(db, [projectId]),
    queryProjectScreenshots(db, [projectId]),
  ]);

  const assets = [...assetRows, ...publicAssets(structuredAssets, projectId)];
  return hideRetiredDemo({
    id: project.id, title: project.title, description: project.description, domain: project.domain,
    ...(project.origin === "student" ? { projectDate: project.projectDate, projectStatus: project.projectStatus } : {}),
    technologies: technologyRows.map(({ name }) => name),
    contributors: [
      ...contributorRows.map(row => ({ ...row, statement: null })),
      ...accountRows,
    ].map(({ status, statement, ...credit }) => ({
      ...credit,
      ...(statement ? { statement } : {}),
      ...(status === "published"
        ? { profileUrl: `/students/${credit.studentId}` }
        : { profileUrl: "", headline: "" }),
    })),
    assets,
    screenshots,
    demo: await queryDemoPresentation(db, projectId, assets),
  });
}
