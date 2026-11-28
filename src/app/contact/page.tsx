import { InquiryPage } from "@/components/inquiry/InquiryPage";
import { getRuntimeDatabase } from "@/db/runtime";
import { publicArticle } from "@/updates/service";
import Link from "next/link";
import styles from "@/components/discovery/discovery.module.css";
export const metadata = { title:"Start an inquiry" };
export const dynamic = "force-dynamic";
export default async function ContactPage({ searchParams }: { searchParams: Promise<{ story?: string }> }) {
 const slug = (await searchParams).story;
 if (typeof slug === "string" && /^[a-z0-9-]{1,120}$/.test(slug)) {
   const story = await publicArticle(getRuntimeDatabase(), slug);
   if (story?.category === "student_success") return <InquiryPage source={{ type: "story", id: story.id, name: story.title, detail: story.excerpt, sourceUrl: `/updates/${story.slug}` }} />;
 }
 return <main className={styles.page}><nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link> / Inquiries</nav><p className="ui-eyebrow">Start a conversation</p><h1 className={`ui-display ${styles.heading}`}>A connection starts<br /><em className="ui-display-accent">with curiosity.</em></h1><p className={styles.intro}>Interested in a student, a project, or an industry collaboration? Open their page and use its inquiry action so your message reaches the right context.</p><div className={styles.paths}><section className={styles.path}><span className="ui-eyebrow">01 / People</span><h2>Connect with talent</h2><p>Find a student whose skills and published work fit your opportunity. Send an inquiry from their portfolio.</p><Link href="/talent">Discover talent <span aria-hidden="true">&#8599;</span></Link></section><section className={styles.path}><span className="ui-eyebrow">02 / Ideas</span><h2>Talk about a project</h2><p>Explore a project’s contributors, evidence, and demos. Use the project inquiry action to start a focused conversation.</p><Link href="/projects">Explore projects <span aria-hidden="true">&#8599;</span></Link></section><section className={styles.path}><span className="ui-eyebrow">03 / Collaboration</span><h2>Explore a partnership</h2><p>Learn about an organization’s published collaborations, then send a contextual inquiry from its partner page.</p><Link href="/partners">Meet industry partners <span aria-hidden="true">&#8599;</span></Link></section></div></main>;
}
