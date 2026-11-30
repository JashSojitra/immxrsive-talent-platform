import "server-only";
import { eq, or } from "drizzle-orm";
import type { Database } from "@/db/client";
import { articleStudents, featuredPeople } from "@/db/schema";
import { publicArticles } from "./service";
export async function featuredIn(db: Pick<Database, "select">, profileId: string) {
  const rows = await db.select({ articleId: articleStudents.articleId }).from(articleStudents).leftJoin(featuredPeople, eq(featuredPeople.id, articleStudents.featuredPersonId)).where(or(eq(articleStudents.profileId, profileId), eq(featuredPeople.profileId, profileId)));
  if (!rows.length) return [];
  const ids = new Set(rows.map(r => r.articleId));
  return (await publicArticles(db, "updates")).filter(p => ids.has(p.id)).map(p => ({ title: p.title, date: p.publishedAt?.toISOString() ?? "", excerpt: p.excerpt, href: `/updates/${p.slug}`, category: p.category }));
}
