ALTER TYPE "public"."inquiry_source_type" ADD VALUE 'story';--> statement-breakpoint
ALTER TYPE "public"."media_kind" ADD VALUE 'featured_person';--> statement-breakpoint
ALTER TABLE "articles" DROP CONSTRAINT "articles_success_profile_check";--> statement-breakpoint
ALTER TABLE "articles" DROP CONSTRAINT "articles_success_approval_check";--> statement-breakpoint
ALTER TABLE "inquiries" DROP CONSTRAINT "inquiries_source_fk_matches_type";--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "featured_person_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "featured_person_role" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "featured_person_media_id" uuid;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "featured_person_email" text;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "consent_source" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "consent_recorded_by" text;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "consent_recorded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inquiries" ADD COLUMN "source_article_id" uuid;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_featured_person_media_id_media_assets_id_fk" FOREIGN KEY ("featured_person_media_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_consent_recorded_by_auth_users_id_fk" FOREIGN KEY ("consent_recorded_by") REFERENCES "public"."auth_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_source_article_id_articles_id_fk" FOREIGN KEY ("source_article_id") REFERENCES "public"."articles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "articles_featured_email_idx" ON "articles" USING btree ("featured_person_email");--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_success_subject_check" CHECK ("articles"."category" <> 'student_success' OR "articles"."student_profile_id" IS NOT NULL OR (length(trim("articles"."featured_person_name")) > 0 AND length(trim("articles"."consent_source")) > 0));--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_featured_person_lengths" CHECK (length("articles"."featured_person_name") <= 120 AND length("articles"."featured_person_role") <= 140 AND length("articles"."consent_source") <= 300);--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_featured_email_normalized" CHECK ("articles"."featured_person_email" IS NULL OR "articles"."featured_person_email" = lower(trim("articles"."featured_person_email")));--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_offline_consent_check" CHECK (("articles"."consent_recorded_at" IS NULL AND "articles"."consent_recorded_by" IS NULL) OR ("articles"."consent_recorded_at" IS NOT NULL AND "articles"."consent_recorded_by" IS NOT NULL AND length(trim("articles"."featured_person_name")) > 0 AND length(trim("articles"."consent_source")) > 0));--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_success_approval_check" CHECK ("articles"."status" <> 'published' OR "articles"."category" <> 'student_success' OR ("articles"."student_profile_id" IS NOT NULL AND "articles"."student_approved_at" IS NOT NULL) OR "articles"."consent_recorded_at" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_source_fk_matches_type" CHECK ((
        ("inquiries"."source_type" = 'student' AND "inquiries"."source_article_id" IS NULL AND "inquiries"."project_id" IS NULL AND (
          ("inquiries"."student_id" IS NOT NULL AND "inquiries"."student_profile_id" IS NULL AND "inquiries"."source_id" = "inquiries"."student_id")
          OR
          ("inquiries"."student_id" IS NULL AND "inquiries"."student_profile_id" IS NOT NULL AND "inquiries"."source_id" = "inquiries"."student_profile_id"::text)
        ))
        OR
        ("inquiries"."source_type" = 'project' AND "inquiries"."source_article_id" IS NULL AND "inquiries"."project_id" IS NOT NULL AND "inquiries"."student_id" IS NULL AND "inquiries"."student_profile_id" IS NULL AND "inquiries"."source_id" = "inquiries"."project_id")
        OR
        ("inquiries"."source_type"::text = 'story' AND "inquiries"."source_article_id" IS NOT NULL AND "inquiries"."project_id" IS NULL AND "inquiries"."student_id" IS NULL AND "inquiries"."student_profile_id" IS NULL AND "inquiries"."source_id" = "inquiries"."source_article_id"::text)
      ));