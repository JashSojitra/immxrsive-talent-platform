CREATE TABLE "project_demo_settings" (
	"project_id" text PRIMARY KEY NOT NULL,
	"display_mode" text,
	"trusted_url" text,
	"trusted_by" text,
	"trusted_at" timestamp with time zone,
	CONSTRAINT "project_demo_display_mode_check" CHECK ("project_demo_settings"."display_mode" IS NULL OR "project_demo_settings"."display_mode" IN ('embed','external','video','static')),
	CONSTRAINT "project_demo_trust_complete" CHECK (("project_demo_settings"."trusted_url" IS NULL AND "project_demo_settings"."trusted_by" IS NULL AND "project_demo_settings"."trusted_at" IS NULL) OR ("project_demo_settings"."trusted_url" LIKE 'https://%' AND "project_demo_settings"."trusted_by" IS NOT NULL AND "project_demo_settings"."trusted_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "project_demo_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_demo_trust_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" text NOT NULL,
	"actor_user_id" text NOT NULL,
	"action" text NOT NULL,
	"demo_url" text NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_demo_trust_action_check" CHECK ("project_demo_trust_events"."action" IN ('granted','revoked','auto_reset')),
	CONSTRAINT "project_demo_trust_note_check" CHECK (length("project_demo_trust_events"."note") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "project_demo_trust_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_demo_settings" ADD CONSTRAINT "project_demo_settings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_demo_settings" ADD CONSTRAINT "project_demo_settings_trusted_by_auth_users_id_fk" FOREIGN KEY ("trusted_by") REFERENCES "public"."auth_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_demo_trust_events" ADD CONSTRAINT "project_demo_trust_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_demo_trust_events" ADD CONSTRAINT "project_demo_trust_events_actor_user_id_auth_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."auth_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_demo_trust_history_idx" ON "project_demo_trust_events" USING btree ("project_id","created_at");--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.project_demo_settings, public.project_demo_trust_events FROM PUBLIC;--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL PRIVILEGES ON TABLE public.project_demo_settings, public.project_demo_trust_events FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL PRIVILEGES ON TABLE public.project_demo_settings, public.project_demo_trust_events FROM authenticated; END IF;
END $$;
