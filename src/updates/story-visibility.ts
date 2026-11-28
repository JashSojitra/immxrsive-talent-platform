import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { articles, studentProfiles } from "@/db/schema";

export const hasOfflineConsent = and(isNotNull(articles.consentRecordedAt), isNotNull(articles.consentRecordedBy))!;
export const publicArticleVisibility = and(eq(articles.status, "published"), or(
  sql`${articles.category} <> 'student_success'`,
  hasOfflineConsent,
  and(eq(studentProfiles.publicationStatus, "published"), isNotNull(articles.studentApprovedAt)),
))!;
