CREATE TABLE "legacy_identity_map" (
  "entity_type" text NOT NULL,
  "legacy_id" text NOT NULL,
  "internal_id" text NOT NULL,
  "source_digest" text NOT NULL,
  CONSTRAINT "legacy_identity_map_entity_type_legacy_id_pk" PRIMARY KEY ("entity_type", "legacy_id"),
  CONSTRAINT "legacy_identity_map_entity_check" CHECK ("legacy_identity_map"."entity_type" IN ('students','projects','companies','collaborations'))
);
--> statement-breakpoint
CREATE TABLE "legacy_student_import" (
  "student_id" text PRIMARY KEY NOT NULL,
  "legacy_email" text,
  "source_claimed" boolean NOT NULL,
  "availability_confirmed" date,
  CONSTRAINT "legacy_student_import_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_identity_map_internal_idx" ON "legacy_identity_map" USING btree ("entity_type","internal_id");
--> statement-breakpoint
CREATE INDEX "legacy_student_import_email_idx" ON "legacy_student_import" USING btree ("legacy_email");
--> statement-breakpoint
ALTER TABLE "legacy_identity_map" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "legacy_student_import" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.legacy_identity_map, public.legacy_student_import FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.legacy_identity_map, public.legacy_student_import FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.legacy_identity_map, public.legacy_student_import FROM authenticated;
  END IF;
END $$;
