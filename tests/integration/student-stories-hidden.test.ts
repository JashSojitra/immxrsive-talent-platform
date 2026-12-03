import "./setup";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createDatabase } from "@/db/client";
import { articles, authUsers } from "@/db/schema";
import { launch } from "@/config/launch";
import { publicArticle, publicArticles } from "@/updates/service";

const url = process.env.TEST_DATABASE_URL!;
const { db, client } = createDatabase(url);
const author = randomUUID();
const story = `hidden-story-${randomUUID().slice(0, 8)}`;
const event = `visible-event-${randomUUID().slice(0, 8)}`;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.insert(authUsers).values({ id: author, name: "Fixture staff", email: `${author}@example.test` });
  const base = { excerpt: "Fixture excerpt", bodyMarkdown: "Fixture body", authorDisplayName: "Fixture staff", status: "published" as const, publishedAt: new Date(), createdBy: author, updatedBy: author };
  await db.insert(articles).values([
    { ...base, slug: story, title: "Hidden fixture story", category: "student_success", featuredPersonName: "Fixture student", consentSource: "Staff — email", consentRecordedAt: new Date(), consentRecordedBy: author },
    { ...base, slug: event, title: "Visible fixture event", category: "event" },
  ]);
});
afterAll(async () => { await client.end(); });

test("with student stories switched off, published stories stay private while events stay public", async () => {
  expect(launch.showStudentStories).toBe(false);
  const all = await publicArticles(db);
  expect(all.some(post => post.slug === story)).toBe(false);
  expect(all.some(post => post.slug === event)).toBe(true);
  expect(await publicArticles(db, "student_success")).toHaveLength(0);
  expect(await publicArticle(db, story)).toBeFalsy();
  expect((await publicArticle(db, event))?.title).toBe("Visible fixture event");
});
