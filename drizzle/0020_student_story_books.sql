CREATE TABLE "article_students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"article_id" uuid NOT NULL,
	"profile_id" uuid,
	"featured_person_id" uuid,
	"name" text DEFAULT '' NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"media_id" uuid,
	"consent_source" text DEFAULT '' NOT NULL,
	"recorded_by" text NOT NULL,
	"display_order" integer NOT NULL,
	CONSTRAINT "article_students_subject_check" CHECK (("article_students"."profile_id" IS NOT NULL)::int + ("article_students"."featured_person_id" IS NOT NULL)::int = 1),
	CONSTRAINT "article_students_consent_check" CHECK ("article_students"."featured_person_id" IS NULL OR length(trim("article_students"."consent_source")) > 0)
);
--> statement-breakpoint
ALTER TABLE "article_students" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "featured_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identity_key" text NOT NULL,
	"name" text NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"media_id" uuid,
	"email" text,
	"profile_id" uuid,
	CONSTRAINT "featured_people_identity_key_unique" UNIQUE("identity_key"),
	CONSTRAINT "featured_people_name_check" CHECK (length(trim("featured_people"."name")) BETWEEN 1 AND 120)
);
--> statement-breakpoint
ALTER TABLE "featured_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "featured_person_id" uuid;--> statement-breakpoint
ALTER TABLE "article_students" ADD CONSTRAINT "article_students_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_students" ADD CONSTRAINT "article_students_profile_id_student_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."student_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_students" ADD CONSTRAINT "article_students_featured_person_id_featured_people_id_fk" FOREIGN KEY ("featured_person_id") REFERENCES "public"."featured_people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_students" ADD CONSTRAINT "article_students_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_students" ADD CONSTRAINT "article_students_recorded_by_auth_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."auth_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "featured_people" ADD CONSTRAINT "featured_people_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "featured_people" ADD CONSTRAINT "featured_people_profile_id_student_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."student_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "article_students_profile_unique" ON "article_students" USING btree ("article_id","profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "article_students_person_unique" ON "article_students" USING btree ("article_id","featured_person_id");--> statement-breakpoint
CREATE INDEX "article_students_profile_idx" ON "article_students" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "article_students_person_idx" ON "article_students" USING btree ("featured_person_id");--> statement-breakpoint
CREATE INDEX "featured_people_email_idx" ON "featured_people" USING btree ("email");--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_featured_person_id_featured_people_id_fk" FOREIGN KEY ("featured_person_id") REFERENCES "public"."featured_people"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
WITH subjects AS (
  SELECT *, CASE WHEN featured_person_email IS NOT NULL THEN 'email:' || featured_person_email
    ELSE 'legacy:' || id::text END AS identity_key
  FROM articles WHERE length(trim(featured_person_name)) > 0
)
INSERT INTO featured_people (id, identity_key, name, role, media_id, email, profile_id)
SELECT DISTINCT ON (identity_key) id, identity_key, featured_person_name, featured_person_role, featured_person_media_id, featured_person_email, student_profile_id
FROM subjects ORDER BY identity_key, published_at DESC NULLS LAST, created_at DESC, id;
--> statement-breakpoint
UPDATE articles a SET featured_person_id = p.id FROM featured_people p
WHERE p.identity_key = CASE WHEN a.featured_person_email IS NOT NULL THEN 'email:' || a.featured_person_email
 ELSE 'legacy:' || a.id::text END
AND length(trim(a.featured_person_name)) > 0;
--> statement-breakpoint
UPDATE featured_people p SET profile_id = sp.id FROM student_affiliations sa JOIN student_profiles sp ON sp.owner_user_id = sa.user_id WHERE p.email = sa.institutional_email AND sa.status = 'verified' AND p.profile_id IS NULL;
--> statement-breakpoint
REVOKE ALL ON featured_people, article_students FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON featured_people, article_students FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON featured_people, article_students FROM authenticated; END IF;
END $$;
