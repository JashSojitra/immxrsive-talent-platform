ALTER TABLE "partner_companies" DROP CONSTRAINT "partner_companies_status_check";--> statement-breakpoint
ALTER TABLE "partner_companies" ADD COLUMN "merged_into_id" uuid;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "merged_into_id" text;--> statement-breakpoint
ALTER TABLE "partner_companies" ADD CONSTRAINT "partner_companies_merged_into_id_partner_companies_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."partner_companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_merged_into_id_students_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_companies_merged_into_idx" ON "partner_companies" USING btree ("merged_into_id");--> statement-breakpoint
CREATE INDEX "students_merged_into_idx" ON "students" USING btree ("merged_into_id");--> statement-breakpoint
ALTER TABLE "partner_companies" ADD CONSTRAINT "partner_companies_merge_check" CHECK (("partner_companies"."status" = 'merged') = ("partner_companies"."merged_into_id" IS NOT NULL) AND "partner_companies"."merged_into_id" IS DISTINCT FROM "partner_companies"."id");--> statement-breakpoint
ALTER TABLE "partner_companies" ADD CONSTRAINT "partner_companies_status_check" CHECK ("partner_companies"."status" IN ('draft','published','merged'));--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_merge_check" CHECK ("students"."merged_into_id" IS NULL OR ("students"."merged_into_id" <> "students"."id" AND "students"."profile_status" = 'unpublished'));