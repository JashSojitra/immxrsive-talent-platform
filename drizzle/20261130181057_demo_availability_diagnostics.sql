CREATE TABLE "operational_diagnostics" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"route" text NOT NULL,
	"integration" text NOT NULL,
	"error_class" text NOT NULL,
	"message" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "operational_diagnostics" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_demo_settings" ADD COLUMN "availability" text DEFAULT 'available' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_demo_settings" ADD COLUMN "replacement_url" text;--> statement-breakpoint
CREATE INDEX "operational_diagnostics_created_at_idx" ON "operational_diagnostics" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "project_demo_settings" ADD CONSTRAINT "project_demo_availability_check" CHECK ("project_demo_settings"."availability" IN ('available','unavailable','archived','replaced'));--> statement-breakpoint
ALTER TABLE "project_demo_settings" ADD CONSTRAINT "project_demo_replacement_check" CHECK ("project_demo_settings"."replacement_url" IS NULL OR ("project_demo_settings"."availability" = 'replaced' AND "project_demo_settings"."replacement_url" LIKE 'https://%' AND length("project_demo_settings"."replacement_url") <= 2048));
--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.operational_diagnostics FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL PRIVILEGES ON TABLE public.operational_diagnostics FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL PRIVILEGES ON TABLE public.operational_diagnostics FROM authenticated; END IF;
END $$;
