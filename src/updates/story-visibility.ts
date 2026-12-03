import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { articles, studentProfiles } from "@/db/schema";
import { launch } from "@/config/launch";

export const hasOfflineConsent = and(isNotNull(articles.consentRecordedAt), isNotNull(articles.consentRecordedBy))!;
/** Public gate for every article surface. While student stories are switched off (src/config/launch.ts), none are public. */
export const publicArticleVisibility = launch.showStudentStories
  ? and(eq(articles.status, "published"), or(
    sql`${articles.category} <> 'student_success'`,
    hasOfflineConsent,
    and(eq(studentProfiles.publicationStatus, "published"), isNotNull(articles.studentApprovedAt)),
  ))!
  : and(eq(articles.status, "published"), sql`${articles.category} <> 'student_success'`)!;
