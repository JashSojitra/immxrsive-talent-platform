ALTER TABLE "projects" ADD COLUMN "showcase_featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "showcase_display_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_showcase_order_range" CHECK ("projects"."showcase_display_order" BETWEEN 0 AND 100000);