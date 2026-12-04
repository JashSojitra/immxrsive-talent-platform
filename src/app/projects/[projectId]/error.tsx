"use client";

import { launch } from "@/config/launch";
import Link from "next/link";

import styles from "@/components/project-detail/project-detail.module.css";

export default function ProjectError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className={styles.page}>
      <div className={styles.spatialBackdrop} aria-hidden="true"><span /><span /><span /></div>
      <section className={styles.inquirySection} aria-labelledby="project-error-title" role="alert">
        <p className={styles.chapter}>Connection interrupted</p>
        <h1 id="project-error-title" className={`ui-display ${styles.stateTitle}`}>Project temporarily<br /><em className="ui-display-accent">unavailable.</em></h1>
        <p>We couldn&apos;t load this project right now. Try the database request again or return to the talent index.</p>
        <div className={styles.stateActions}>
          <button className={styles.inquiryCta} type="button" onClick={reset}>Try again <span aria-hidden="true">↻</span></button>
          <Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Return to talent index" : "See the showcase"}</Link>
        </div>
      </section>
    </main>
  );
}
