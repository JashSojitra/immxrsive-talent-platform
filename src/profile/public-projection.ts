import { featuredIn } from "@/updates/featured-in";
import { backgroundEntry } from "@/profile/background";
import { publicAvailabilityState } from "@/profile/availability";
import { withoutPublicContacts, publicContactSafeUrl } from "@/lib/public-contact";
import { and, asc, eq, inArray } from "drizzle-orm";
import { queryFeaturedProjectRows, queryStructuredProjectAssets, publicAssets } from "@/projects/public-evidence";
import { queryCuratedCredits } from "@/admin/public";

import type { Database } from "@/db/client";
import {
  authUsers,
  skills,
  studentProfileAvailability,
  studentProfileEducation,
  studentProfileExperience,
  studentProfileLinks,
  studentProfiles,
  studentProfileSkills,
  projectTechnologies,
} from "@/db/schema";
import type { PublicStudentProfile } from "@/db/queries/student-profile";
import type { PrivateStudentProfile } from "@/profile/service";

type ProjectionSelector =
  | { profileId: string; ownerUserId?: never }
  | { ownerUserId: string; profileId?: never };

export async function querySelfServiceProfileProjection(
  db: Database,
  selector: ProjectionSelector,
  requirePublished = true,
): Promise<PublicStudentProfile | null> {
  const selectorCondition = selector.profileId !== undefined
    ? eq(studentProfiles.id, selector.profileId)
    : eq(studentProfiles.ownerUserId, selector.ownerUserId);
  const conditions = [selectorCondition];
  if (requirePublished) conditions.push(eq(studentProfiles.publicationStatus, "published"));

  const [profile] = await db.select({
    id: studentProfiles.id,
    name: authUsers.name,
    avatarMediaId: studentProfiles.avatarMediaId,
    headline: studentProfiles.headline,
    biography: studentProfiles.biography,
    publicLocation: studentProfiles.publicLocation,
    program: studentProfiles.program,
    status: studentProfiles.studentStatus,
    availabilityState: studentProfiles.availabilityState,
    availabilityLastConfirmed: studentProfiles.availabilityLastConfirmed,
    showAvailability: studentProfiles.showAvailability,
    showProfessionalLinks: studentProfiles.showProfessionalLinks,
    showPublicLocation: studentProfiles.showPublicLocation,
    showEducation: studentProfiles.showEducation,
    showExperience: studentProfiles.showExperience,
    presentationPreset: studentProfiles.presentationPreset,
    heroMedia: studentProfiles.heroMedia,
    sectionOrder: studentProfiles.sectionOrder,
  }).from(studentProfiles)
    .innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
    .where(and(...conditions)).limit(1);
  if (!profile) return null;
  const availabilityState = publicAvailabilityState(profile.availabilityState, profile.availabilityLastConfirmed);
  const showOpportunityTypes = profile.showAvailability && availabilityState === "active-talent";

  const [skillRows, availabilityRows, linkRows, educationRows, experienceRows] = await Promise.all([
    db.select({ name: skills.name }).from(studentProfileSkills)
      .innerJoin(skills, eq(skills.id, studentProfileSkills.skillId))
      .where(eq(studentProfileSkills.profileId, profile.id))
      .orderBy(asc(studentProfileSkills.displayOrder), asc(skills.name)),
    showOpportunityTypes
      ? db.select({ value: studentProfileAvailability.availabilityValue })
          .from(studentProfileAvailability)
          .where(eq(studentProfileAvailability.profileId, profile.id))
          .orderBy(asc(studentProfileAvailability.displayOrder))
      : Promise.resolve([]),
    profile.showProfessionalLinks
      ? db.select({
          type: studentProfileLinks.linkType,
          label: studentProfileLinks.label,
          url: studentProfileLinks.url,
        }).from(studentProfileLinks)
          .where(eq(studentProfileLinks.profileId, profile.id))
          .orderBy(asc(studentProfileLinks.displayOrder))
      : Promise.resolve([]),
    profile.showEducation
      ? db.select({ title: studentProfileEducation.title, organisation: studentProfileEducation.organisation, location: studentProfileEducation.location, start: studentProfileEducation.start, end: studentProfileEducation.end, description: studentProfileEducation.description })
          .from(studentProfileEducation)
          .where(eq(studentProfileEducation.profileId, profile.id))
          .orderBy(asc(studentProfileEducation.displayOrder))
      : Promise.resolve([]),
    profile.showExperience
      ? db.select({ title: studentProfileExperience.title, organisation: studentProfileExperience.organisation, location: studentProfileExperience.location, start: studentProfileExperience.start, end: studentProfileExperience.end, description: studentProfileExperience.description })
          .from(studentProfileExperience)
          .where(eq(studentProfileExperience.profileId, profile.id))
          .orderBy(asc(studentProfileExperience.displayOrder))
      : Promise.resolve([]),
  ]);

  const projectRows = await queryFeaturedProjectRows(db, [profile.id]);
  const ids = projectRows.map(project => project.id);
  const [projectAssets, technologies, curatedCredits, featuredArticles] = await Promise.all([
    queryStructuredProjectAssets(db, ids),
    ids.length ? db.select({ projectId: projectTechnologies.projectId, name: projectTechnologies.technologyName }).from(projectTechnologies).where(inArray(projectTechnologies.projectId, ids)).orderBy(projectTechnologies.displayOrder) : Promise.resolve([]),
    queryCuratedCredits(db, profile.id),
    requirePublished ? featuredIn(db, profile.id) : Promise.resolve([]),
  ]);
  return withoutPublicContacts({
    id: profile.id,
    name: profile.name,
    avatarMediaId: profile.avatarMediaId,
    headline: profile.headline,
    biography: profile.biography,
    program: profile.program,
    status: profile.status,
    skills: skillRows.map(({ name }) => name),
    projects: projectRows.map(project => ({ id: project.id, title: project.title, description: project.description, domain: project.domain, role: project.role, technologies: technologies.filter(t => t.projectId === project.id).map(t => t.name), links: publicAssets(projectAssets, project.id) })),
    curatedCredits,
    featuredIn: featuredArticles,
    presentationPreset: profile.presentationPreset as PublicStudentProfile["presentationPreset"],
    heroMedia: profile.heroMedia as PublicStudentProfile["heroMedia"],
    sectionOrder: profile.sectionOrder,
    ...(profile.showPublicLocation && profile.publicLocation
      ? { location: profile.publicLocation }
      : {}),
    availabilityState,
    ...(showOpportunityTypes
      ? { availability: availabilityRows.map(({ value }) => value) }
      : {}),
    ...(profile.showProfessionalLinks ? { links: linkRows.filter(link => link.type !== "linkedin" && publicContactSafeUrl(link.url)) } : {}),
    ...(profile.showEducation
      ? { education: educationRows.map(backgroundEntry) }
      : {}),
    ...(profile.showExperience
      ? { experience: experienceRows.map(backgroundEntry) }
      : {}),
  });
}

export function hiddenProfileFields(profile: PrivateStudentProfile) {
  return [
    !profile.showAvailability && profile.availability.length > 0 ? "Availability" : null,
    !profile.showProfessionalLinks && Boolean(
      profile.linkedinUrl || profile.githubUrl || profile.externalLinks.length,
    ) ? "Professional links" : null,
    !profile.showPublicLocation && profile.publicLocation ? "Location" : null,
    !profile.showEducation && profile.education.length > 0 ? "Education" : null,
    !profile.showExperience && profile.experience.length > 0 ? "Experience" : null,
  ].filter((value): value is string => Boolean(value));
}
