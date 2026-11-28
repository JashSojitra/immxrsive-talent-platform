import "server-only";
import type { Database } from "@/db/client";
import { publicArticles } from "./service";
import { padStoryVolumes, newsstandPapers } from "./world-content";
export async function worldUpdates(db: Database) {
  const [stories, updates] = await Promise.all([publicArticles(db, "student_success", 7), publicArticles(db, "updates", 5)]);
  const volumes = stories.map(({ student, title, excerpt, slug }) => ({
    name: student?.name ?? title,
    role: student?.headline || "Student story",
    photoUrl: student?.avatarMediaId ? `/media/${student.avatarMediaId}` : null,
    excerpt,
    href: `/updates/${slug}`,
    profileHref: student?.id ? `/students/${student.id}` : null,
  }));
  return { volumes: padStoryVolumes(volumes), papers: newsstandPapers(updates) };
}
