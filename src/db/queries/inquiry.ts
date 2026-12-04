import { z } from "zod";
import { and, eq, isNotNull, isNull } from "drizzle-orm";

import type { Database } from "@/db/client";
import { publicArticleVisibility } from "@/updates/story-visibility";
import { redactPublicContact } from "@/lib/public-contact";
import { articles, authUsers, partnerCompanies, partnerInquiries, inquiries, projects, studentAffiliations, studentProfiles, students } from "@/db/schema";
import type { InquiryRequest } from "@/validation/inquiry";

export interface InquiryConfirmation {
  id: string;
  message: string;
}

export async function createContextualInquiry(
  db: Database,
  input: InquiryRequest,
): Promise<InquiryConfirmation | null> {
  return db.transaction(async (tx) => {
    if (input.sourceType === "partner") {
      if (!z.uuid().safeParse(input.sourceId).success) return null;
      const [company] = await tx.select().from(partnerCompanies).where(and(eq(partnerCompanies.id,input.sourceId),eq(partnerCompanies.status,"published"))).for("share");
      if (!company) return null;
      const [created] = await tx.insert(partnerInquiries).values({companyId:company.id,sourceName:company.content.name,content:{companyName:input.companyName,contactName:input.contactName,contactEmail:input.contactEmail,description:input.description}}).returning({id:partnerInquiries.id});
      return {id:created.id,message:"Collaboration inquiry submitted successfully."};
    }
    const source = input.sourceType === "student"
      ? await resolveStudentSource(tx, input.sourceId)
      : input.sourceType === "story" ? await resolveStorySource(tx, input.sourceId)
        : await resolveProjectSource(tx, input.sourceId);

    if (!source) return null;

    const [created] = await tx
      .insert(inquiries)
      .values({
        sourceType: input.sourceType,
        sourceId: source.id,
        sourceName: redactPublicContact(source.name),
        sourceUrl: source.url,
        studentId: source.studentId,
        studentProfileId: source.studentProfileId,
        projectId: source.projectId,
        sourceArticleId: input.sourceType === "story" ? source.id : null,
        companyName: input.companyName,
        contactName: input.contactName,
        contactEmail: input.contactEmail,
        description: input.description,
      })
      .returning({ id: inquiries.id });

    if (!created) throw new Error("Inquiry insert did not return a record.");
    return { id: created.id, message: "Inquiry submitted successfully." };
  });
}

type InquiryTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function resolveStudentSource(db: InquiryTransaction, sourceId: string) {
  const [student] = await db
    .select({ id: students.id, name: students.name })
    .from(students)
    .where(and(eq(students.id, sourceId), eq(students.profileStatus, "published")))
    .limit(1).for("share");

  if (student) return {
    ...student, url: `/students/${student.id}`,
    studentId: student.id, studentProfileId: null, projectId: null,
  };

  // Validate before comparing against a UUID column so malformed public IDs
  // remain an unavailable source, rather than a PostgreSQL cast error.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceId)) return null;
  const [profile] = await db
    .select({ id: studentProfiles.id, name: authUsers.name })
    .from(studentProfiles)
    .innerJoin(authUsers, eq(authUsers.id, studentProfiles.ownerUserId))
    .innerJoin(studentAffiliations, eq(studentAffiliations.userId, studentProfiles.ownerUserId))
    .where(and(
      eq(studentProfiles.id, sourceId),
      eq(studentProfiles.publicationStatus, "published"),
      isNotNull(studentProfiles.studentStatus),
      eq(studentAffiliations.status, "verified"),
    ))
    .limit(1)
    .for("share");

  return profile ? {
    ...profile, url: `/students/${profile.id}`,
    studentId: null, studentProfileId: profile.id, projectId: null,
  } : null;
}

async function resolveProjectSource(db: InquiryTransaction, sourceId: string) {
  const [project] = await db
    .select({ id: projects.id, name: projects.title })
    .from(projects)
    .where(and(eq(projects.id, sourceId), isNull(projects.deletedAt), eq(projects.publicationStatus, "published")))
    .limit(1);

  return project ? {
    ...project, url: `/projects/${project.id}`,
    studentId: null, studentProfileId: null, projectId: project.id,
  } : null;
}

async function resolveStorySource(db: InquiryTransaction, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [story] = await db.select({ id: articles.id, name: articles.title, slug: articles.slug })
    .from(articles).leftJoin(studentProfiles, eq(studentProfiles.id, articles.studentProfileId))
    .where(and(eq(articles.id, id), eq(articles.category, "student_success"), publicArticleVisibility))
    .for("share", { of: articles });
  return story ? { id: story.id, name: story.name, url: `/updates/${story.slug}`, studentId: null, studentProfileId: null, projectId: null } : null;
}
