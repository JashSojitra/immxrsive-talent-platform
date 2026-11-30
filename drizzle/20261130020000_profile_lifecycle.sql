CREATE TYPE "public"."availability_state" AS ENUM('active-talent', 'showcase-only');
--> statement-breakpoint
ALTER TABLE "students"
  ADD COLUMN "publication_managed_locally" boolean DEFAULT false NOT NULL,
  ADD COLUMN "availability_state" "availability_state" DEFAULT 'showcase-only' NOT NULL,
  ADD COLUMN "availability_last_confirmed" date,
  ADD COLUMN "retired_at" timestamp with time zone,
  ADD COLUMN "retired_with_public_credit" boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT "students_retirement_check" CHECK ("students"."retired_at" IS NULL OR "students"."profile_status" = 'unpublished');
--> statement-breakpoint
ALTER TABLE "student_profiles"
  ADD COLUMN "availability_state" "availability_state" DEFAULT 'showcase-only' NOT NULL,
  ADD COLUMN "availability_last_confirmed" date,
  ADD COLUMN "retired_at" timestamp with time zone,
  ADD COLUMN "retired_with_public_credit" boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT "student_profiles_retirement_check" CHECK ("student_profiles"."retired_at" IS NULL OR "student_profiles"."publication_status" = 'unpublished');
--> statement-breakpoint
UPDATE "students" AS student
SET "availability_last_confirmed" = source."availability_confirmed"
FROM "legacy_student_import" AS source
WHERE source."student_id" = student."id";
--> statement-breakpoint
UPDATE "students" AS student
SET "availability_state" = 'active-talent'
WHERE EXISTS (SELECT 1 FROM "student_availability" AS option WHERE option."student_id" = student."id");
--> statement-breakpoint
UPDATE "student_profiles" AS profile
SET "availability_state" = 'active-talent'
WHERE profile."show_availability" AND EXISTS (
  SELECT 1 FROM "student_profile_availability" AS option WHERE option."profile_id" = profile."id"
);
