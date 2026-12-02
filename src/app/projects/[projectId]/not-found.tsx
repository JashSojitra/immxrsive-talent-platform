import { launch } from "@/config/launch";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/BrandLogo";
import styles from "@/components/project-detail/project-detail.module.css";

export default function ProjectNotFound() {
  return (
    <main className={styles.page}>
      <div className={styles.spatialBackdrop} aria-hidden="true"><span /><span /><span /></div>
      <header className={styles.siteHeader}>
        <BrandLogo className={styles.brand} />
        <nav aria-label="Primary navigation"><Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Talent" : "Showcase"}</Link></nav>
      </header>
      <section className={styles.inquirySection} aria-labelledby="not-found-title">
        <p className={styles.chapter}>404 / No project signal</p>
        <h1 id="not-found-title" className={`ui-display ${styles.stateTitle}`}>Project<br /><em className="ui-display-accent">not available.</em></h1>
        <p>The requested project could not be found.</p>
        <Link className={styles.inquiryCta} href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Return to talent index" : "See the showcase"} <span aria-hidden="true">↗</span></Link>
      </section>
    </main>
  );
}
