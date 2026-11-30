ALTER TABLE "legacy_student_import" ADD COLUMN "owner_user_id" text;
--> statement-breakpoint
ALTER TABLE "legacy_student_import" ADD CONSTRAINT "legacy_student_import_owner_user_id_unique" UNIQUE ("owner_user_id");
--> statement-breakpoint
ALTER TABLE "legacy_student_import" ADD CONSTRAINT "legacy_student_import_owner_user_id_auth_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."auth_users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "profile_claims" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "student_id" text NOT NULL,
  "claimant_user_id" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "profile_claims_status_check" CHECK ("profile_claims"."status" IN ('pending', 'approved', 'rejected')),
  CONSTRAINT "profile_claims_student_id_legacy_student_import_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."legacy_student_import"("student_id") ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "profile_claims_claimant_user_id_auth_users_id_fk" FOREIGN KEY ("claimant_user_id") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX "profile_claims_pending_unique" ON "profile_claims" USING btree ("student_id","claimant_user_id") WHERE "profile_claims"."status" = 'pending';
--> statement-breakpoint
CREATE INDEX "profile_claims_queue_idx" ON "profile_claims" USING btree ("status","created_at");
--> statement-breakpoint
CREATE INDEX "profile_claims_claimant_idx" ON "profile_claims" USING btree ("claimant_user_id");
--> statement-breakpoint
ALTER TABLE "profile_claims" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.profile_claims FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.profile_claims FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.profile_claims FROM authenticated;
  END IF;
END $$;
