import { launch } from "@/config/launch";
import "server-only";
import type { Database } from "@/db/client";
import { listPublicProjects } from "@/projects/public-directory";
import { SHOWCASE_SLOTS, type ShowcaseProject } from "@/components/world/world-content";
import { publicArticles } from "./service";
import { NEWSSTAND_SLOTS, padStoryVolumes, newsstandPapers, studentBooks } from "./world-content";
export async function worldStories(db: Database) {
  // Books include students tagged in news, so they follow the student stories switch as a whole.
  if (!launch.showStudentStories) return padStoryVolumes([]);
  return padStoryVolumes(studentBooks(await publicArticles(db)));
}

export async function worldUpdates(db: Database) {
  const [volumes, updates] = await Promise.all([worldStories(db), publicArticles(db, "updates", NEWSSTAND_SLOTS)]);
  return { volumes, papers: newsstandPapers(updates) };
}

export async function worldShowcase(db: Database): Promise<ShowcaseProject[]> {
  const projects = await listPublicProjects(db, { featuredLimit: SHOWCASE_SLOTS });
  return projects.map(({ id, title, description, domain, technologies, media }) => {
    const text = description.trim();
    return {
      id, title, domain, tags: technologies,
      summary: text.length > 240 ? `${text.slice(0, 239).trimEnd()}…` : text,
      thumbnail: media[0] ?? null,
    };
  });
}
