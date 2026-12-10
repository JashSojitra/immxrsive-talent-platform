import type { Metadata } from "next";
import Link from "next/link";
import { getRuntimeDatabase } from "@/db/runtime";
import { publicArticles } from "@/updates/service";
import { categories as allCategories, categoryLabel } from "@/updates/policy";
import { siteUrl } from "@/lib/site-url";
import { launch } from "@/config/launch";

const categories = allCategories.filter(c => launch.showStudentStories || c !== "student_success");
import { ArticleCard } from "@/updates/Cards";
import styles from "@/updates/updates.module.css";
export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata {
  const site = siteUrl();
  return { title: "Updates & Stories", description: "Student stories, events and news from ImmXrsive.", alternates: { canonical: `${site}/updates`, types: { "application/rss+xml": `${site}/updates/rss.xml` } } };
}
export default async function Updates({ searchParams }: { searchParams: Promise<{ category?: string; page?: string }> }) {
  const query = await searchParams; const category = categories.find(c => c === query.category);
  const posts = await publicArticles(getRuntimeDatabase(), category);
  const page = Math.max(1, Math.min(Math.ceil(posts.length / 12) || 1, Number.parseInt(query.page || "1", 10) || 1));
  const pageHref = (p: number) => `/updates?${new URLSearchParams({ ...(category ? { category } : {}), page: String(p) })}`;
  return <main className={styles.page}><header className={styles.heading}><p className="ui-eyebrow">From ImmXrsive</p><h1 className="ui-display">Updates<br /><em className="ui-display-accent">{launch.showStudentStories ? <>&amp; stories.</> : <>&amp; events.</>}</em></h1><p>What we&apos;re building, where we&apos;re gathering, and the people moving things forward.</p></header><nav className={styles.filters} aria-label="Update categories"><Link className={`ui-button ui-button-compact ${!category ? "ui-button-primary" : ""}`} href="/updates" aria-current={!category ? "page" : undefined}>All</Link>{categories.map(c=><Link key={c} className={`ui-button ui-button-compact ${category === c ? "ui-button-primary" : ""}`} href={`/updates?category=${c}`} aria-current={category===c ? "page" : undefined}>{categoryLabel[c]}</Link>)}</nav>{posts.length ? <div className={styles.grid}>{posts.slice((page-1)*12,page*12).map(a=><ArticleCard article={a} key={a.id} />)}</div> : <p className={styles.empty}>Updates coming soon. Published news and events will appear here.</p>}<nav className={styles.actions} aria-label="Pagination">{page>1 && <Link href={pageHref(page-1)}>Previous</Link>}{posts.length>12 && <span>Page {page} of {Math.ceil(posts.length/12)}</span>}{page*12<posts.length && <Link href={pageHref(page+1)}>Next</Link>}</nav><Link href="/updates/rss.xml">Subscribe via RSS</Link></main>;
}
