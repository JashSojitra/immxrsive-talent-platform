import { InquiryPage } from "@/components/inquiry/InquiryPage";
import { getRuntimeDatabase } from "@/db/runtime";
import { publicArticle } from "@/updates/service";
import { launch } from "@/config/launch";
import { CollaborationLink } from "@/components/layout/CollaborationLink";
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
 return <main className={styles.page}>
   <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link> / Inquiries</nav>
   <h1 className={`ui-display ${styles.heading}`}>Work with ImmXrsive.</h1>
   <div className={styles.paths}>
     <section className={styles.path}><h2>Industry collaboration</h2><CollaborationLink className="ui-button ui-button-primary" /></section>
     <section className={styles.path}><h2>Talk about a project</h2><p>Open a project and use its inquiry action to start a conversation.</p><Link href={launch.showProjectsDirectory ? "/projects" : "/showcase"}>{launch.showProjectsDirectory ? "Explore projects" : "See the showcase"}</Link></section>
     {launch.showTalent && <section className={styles.path}><h2>Connect with talent</h2><Link href="/talent">Discover talent</Link></section>}
     {launch.showPartners && <section className={styles.path}><h2>Explore partnerships</h2><Link href="/partners">Meet industry partners</Link></section>}
   </div>
 </main>;
}
