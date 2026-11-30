ALTER TABLE "articles" DROP CONSTRAINT "articles_success_approval_check";--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_success_consent_check" CHECK ("articles"."status" <> 'published' OR "articles"."category" <> 'student_success' OR "articles"."student_profile_id" IS NOT NULL OR "articles"."consent_recorded_at" IS NOT NULL);
