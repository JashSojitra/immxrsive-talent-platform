import type { PublicArticle } from "./service";
export type StoryHighlight = { title: string; date: string; excerpt: string; href: string; category: "student_success" | "news" | "event"; cover?: { url: string; alt: string } | null };
export type StoryVolume = { key?: string; highlights?: StoryHighlight[]; name: string; role: string; photoUrl: string | null; excerpt: string; href: string | null; profileHref?: string | null };
export const NEWSSTAND_SLOTS = 5;
export type NewsPaper = {
  title: string;
  date: string;
  excerpt: string;
  href: string;
  category: "news" | "event";
  cover: { url: string; alt: string } | null;
};
const paperDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Toronto", year: "numeric", month: "long", day: "numeric",
});
export function formatPaperDate(date: string): string {
  return date ? paperDate.format(new Date(date)) : "";
}

export const comingSoonVolume: StoryVolume = { name: "Coming Soon", role: "Student story", photoUrl: null, excerpt: "A student story is being prepared.", href: null, highlights: [] };
export function padStoryVolumes(volumes: StoryVolume[]): StoryVolume[] { return Array.from({ length: Math.max(7, volumes.length) }, (_, index) => volumes[index] ?? { ...comingSoonVolume }); }
function articleCover(post: PublicArticle) {
  return post.coverMediaId ? { url: "/media/" + post.coverMediaId + "?variant=directory", alt: post.coverAlt } : null;
}

export function newsstandPapers(posts: PublicArticle[]): NewsPaper[] {
  return posts.flatMap(p => {
    if (p.category !== "event" && p.category !== "news") return [];
    return [{
      title: p.title, date: p.publishedAt ? new Date(p.publishedAt).toISOString() : "",
      excerpt: p.excerpt, href: `/updates/${p.slug}`, category: p.category,
      cover: articleCover(p),
    }];
  }).slice(0, NEWSSTAND_SLOTS);
}
export function studentKey(student: NonNullable<PublicArticle["student"]>) {
  return student.id ? `profile:${student.id}` : student.featuredPersonId ? `person:${student.featuredPersonId}` : `legacy:${student.name.toLowerCase()}|${student.avatarMediaId ?? ""}`;
}
function newest<T extends PublicArticle>(posts: T[]): T[] {
  return [...posts].sort((a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime() || b.id.localeCompare(a.id));
}
export function storyPosts<T extends PublicArticle>(posts: T[]) {
  const seen = new Set<string>();
  return newest(posts).filter(post => {
    if (post.category !== "student_success" || !post.student) return false;
    const key = studentKey(post.student); if (seen.has(key)) return false; seen.add(key); return true;
  }).slice(0, 6);
}
export function studentBooks(posts: PublicArticle[]): StoryVolume[] {
  const books = new Map<string, StoryVolume>();
  for (const post of newest(posts)) {
    const subjects = post.category === "student_success" && post.student ? [post.student] : post.taggedStudents ?? [];
    for (const student of subjects) {
      const key = studentKey(student);
      let book = books.get(key);
      if (!book) {
        book = { key, name: student.name, role: student.headline || "Student", photoUrl: student.avatarMediaId ? `/media/${student.avatarMediaId}` : null, excerpt: post.excerpt, href: `/updates/${post.slug}`, profileHref: student.id ? `/students/${student.id}` : null, highlights: [] };
        books.set(key, book);
      }
      const href = `/updates/${post.slug}`;
      if (!book.highlights!.some(highlight => highlight.href === href)) {
        book.highlights!.push({
          title: post.title,
          date: post.publishedAt ? new Date(post.publishedAt).toISOString() : "",
          excerpt: post.excerpt,
          href,
          category: post.category,
          cover: articleCover(post),
        });
      }
    }
  }
  return [...books.values()];
}
export function safeStoryMessage(origin: string, expected: string, data: unknown): string | null {
  if (origin !== expected || !data || typeof data !== "object" || !("type" in data) || data.type !== "immxrsive:open-story" || !("href" in data) || typeof data.href !== "string") return null;
  return /^(?:\/updates\/[a-z0-9]+(?:-[a-z0-9]+)*|\/students\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(data.href) ? data.href : null;
}
