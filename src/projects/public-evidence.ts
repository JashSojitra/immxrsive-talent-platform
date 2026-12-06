import { and, asc, count, eq, inArray, or, sql, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { authUsers, projects, projectMemberships, projectContributions, projectRoles, studentProfiles, studentAffiliations, projectRepositories, projectLinks, projectMedia, projectDemoSettings } from "@/db/schema";
import { safeEvidenceUrl } from "./evidence-url";
import type { PublicProjectAsset } from "@/db/queries/project-detail";

export async function queryStructuredProjectAssets(db: Database, ids: string[]) {
  if (!ids.length) return [];
  const [repos, links, media] = await Promise.all([
    db.select({ projectId: projectRepositories.projectId, url: projectRepositories.url }).from(projectRepositories).where(inArray(projectRepositories.projectId, ids)).orderBy(projectRepositories.displayOrder, projectRepositories.id),
    db.select({ projectId: projectLinks.projectId, url: projectLinks.url, label: projectLinks.label }).from(projectLinks).where(inArray(projectLinks.projectId, ids)).orderBy(projectLinks.displayOrder, projectLinks.id),
    db.select({ projectId: projectMedia.projectId, url: projectMedia.url, label: projectMedia.label, type: projectMedia.kind, altText: projectMedia.altText }).from(projectMedia).where(inArray(projectMedia.projectId, ids)).orderBy(projectMedia.displayOrder, projectMedia.id),
  ]);
  return [...repos.map(row => ({ ...row, type: "repository", label: "Source repository" })), ...links.map(row => ({ ...row, type: "link" })), ...media.map(({ altText, ...row }) => ({ ...row, ...(altText ? { altText } : {}) }))];
}

export async function queryProfileProjectAssets(db: Database, ids: string[]) {
  if (!ids.length) return [];
  const [assets, settings] = await Promise.all([
    queryStructuredProjectAssets(db, ids),
    db.select({ projectId: projectDemoSettings.projectId, availability: projectDemoSettings.availability })
      .from(projectDemoSettings).where(inArray(projectDemoSettings.projectId, ids)),
  ]);
  const retired = new Set(settings.filter(row => row.availability !== "available").map(row => row.projectId));
  if (!retired.size) return assets;
  const oldUrls = new Map<string, Set<string>>();
  for (const asset of assets) {
    if (asset.type !== "playable" || !retired.has(asset.projectId)) continue;
    const urls = oldUrls.get(asset.projectId) ?? new Set<string>();
    urls.add(safeEvidenceUrl(asset.url) ?? asset.url);
    oldUrls.set(asset.projectId, urls);
  }
  return assets.filter(asset => !oldUrls.get(asset.projectId)?.has(safeEvidenceUrl(asset.url) ?? asset.url));
}

export function accountEvidenceConditions() {
  return and(eq(projectMemberships.state, "accepted"), eq(projectContributions.publicVisible, true), eq(studentAffiliations.status, "verified"));
}
export async function queryAccountContributors(db: Database, projectId: string) {
  return db.select({ studentId: studentProfiles.id, name: authUsers.name, headline: studentProfiles.headline, role: projectRoles.name, status: studentProfiles.publicationStatus, statement: sql<string | null>`CASE WHEN ${studentProfiles.publicationStatus} = 'published' THEN ${projectContributions.statement} END` })
    .from(projectMemberships).innerJoin(projectContributions, eq(projectContributions.membershipId, projectMemberships.id))
    .innerJoin(projectRoles, eq(projectRoles.id, projectContributions.roleId))
    .innerJoin(studentProfiles, eq(studentProfiles.id, projectMemberships.profileId))
    .innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
    .innerJoin(studentAffiliations, eq(studentAffiliations.userId, studentProfiles.ownerUserId))
    .where(and(eq(projectMemberships.projectId, projectId), accountEvidenceConditions(),
      or(eq(studentProfiles.publicationStatus, "published"), eq(studentProfiles.retiredWithPublicCredit, true)))).orderBy(asc(authUsers.name), asc(studentProfiles.id));
}
function featuredProjectConditions(profileIds: string[]) {
  return and(inArray(studentProfiles.id, profileIds), accountEvidenceConditions(),
    eq(studentProfiles.publicationStatus, "published"), eq(projectContributions.featured, true),
    isNull(projects.deletedAt), eq(projects.publicationStatus, "published"));
}

export async function queryFeaturedProjectCounts(db: Database, profileIds: string[]) {
  if (!profileIds.length) return [];
  return db.select({ profileId: studentProfiles.id, count: count() })
    .from(projectMemberships)
    .innerJoin(projectContributions, eq(projectContributions.membershipId, projectMemberships.id))
    .innerJoin(projects, eq(projects.id, projectMemberships.projectId))
    .innerJoin(studentProfiles, eq(studentProfiles.id, projectMemberships.profileId))
    .innerJoin(studentAffiliations, eq(studentAffiliations.userId, studentProfiles.ownerUserId))
    .where(featuredProjectConditions(profileIds)).groupBy(studentProfiles.id);
}

export async function queryFeaturedProjectRows(db: Database, profileIds: string[]) {
  if (!profileIds.length) return [];
  return db.select({ profileId: studentProfiles.id, id: projects.id, title: projects.title, description: projects.description, domain: projects.domain, role: projectRoles.name })
    .from(projectMemberships).innerJoin(projectContributions, eq(projectContributions.membershipId, projectMemberships.id))
    .innerJoin(projectRoles, eq(projectRoles.id, projectContributions.roleId))
    .innerJoin(projects, eq(projects.id, projectMemberships.projectId))
    .innerJoin(studentProfiles, eq(studentProfiles.id, projectMemberships.profileId))
    .innerJoin(studentAffiliations, eq(studentAffiliations.userId, studentProfiles.ownerUserId))
    .where(featuredProjectConditions(profileIds))
    .orderBy(asc(projects.title), asc(projects.id));
}
export function publicAssets(rows: Array<PublicProjectAsset & { projectId: string }>, projectId: string): PublicProjectAsset[] {
  return rows.filter(row => row.projectId === projectId).map(({ type, label, url, altText }) => ({ type, label, url, ...(altText ? { altText } : {}) }));
}
