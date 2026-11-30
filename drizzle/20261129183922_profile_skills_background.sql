ALTER TABLE "skills" ADD COLUMN "is_standard" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_education" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_education" ADD COLUMN "organisation" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_education" ADD COLUMN "location" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_education" ADD COLUMN "start_month" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_education" ADD COLUMN "end_month" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_experience" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_experience" ADD COLUMN "organisation" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_experience" ADD COLUMN "location" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_experience" ADD COLUMN "start_month" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profile_experience" ADD COLUMN "end_month" text DEFAULT '' NOT NULL;
--> statement-breakpoint
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_30b7f8482c4f570c063e', 'Next.js', 'next.js', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_a7056a455639d1c7deec', 'SQL', 'sql', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_c1ba60ce13586503a21a', 'Java', 'java', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_f1deb75fa21d3c47a6e7', 'C++', 'c++', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_b949c922b6ef9ffbf41e', 'Git', 'git', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_32fd72a0e0746043a1cc', 'AWS', 'aws', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_3140d22d8cb307e2e7ff', 'Azure', 'azure', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_68edc75c015e2e10f7fe', 'Vercel', 'vercel', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_fe7ceb7816ed0e35c7a7', 'Supabase', 'supabase', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_91231ff9ab6685fac02e', 'MongoDB', 'mongodb', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_572a14164bde322ae7c9', 'Express', 'express', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_324f92a9b7c1751f0683', 'REST APIs', 'rest apis', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_cc760bd146368600b967', 'LLMs', 'llms', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_f77fb5fc13e89e5de286', 'RAG', 'rag', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_d591a7cb7e700672a854', 'AI Agents', 'ai agents', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_03312bee2e657c9ed724', 'PyTorch', 'pytorch', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_90cf7bd8432d0199fb2b', 'TensorFlow', 'tensorflow', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_ebd1337f549061bee8b0', 'Unreal Engine', 'unreal engine', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_233935327d157dbddbd4', 'Vite', 'vite', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_f854d412632cc5cf4d35', 'GSAP', 'gsap', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_b921910253d9e48f4f54', 'MapLibre', 'maplibre', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_81e06505e8bee4e4f631', 'Sanity CMS', 'sanity cms', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_9b75557a1b68d6d6c1f5', 'Playwright', 'playwright', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
INSERT INTO skills (id, name, normalized_name, display_order, is_standard) SELECT 'skill_a34b934115f4335b91fd', 'UI Design', 'ui design', greatest(coalesce(max(display_order), -1), 999) + 1, true FROM skills ON CONFLICT DO NOTHING;
