import "server-only";
import type { Database } from "@/db/client";
import { publicArticles } from "./service";
import { padStoryVolumes, newsstandPapers, studentBooks } from "./world-content";
export async function worldUpdates(db: Database) {
  const [posts, updates] = await Promise.all([publicArticles(db), publicArticles(db, "updates", 5)]);
  return { volumes: padStoryVolumes(studentBooks(posts)), papers: newsstandPapers(updates) };
}
