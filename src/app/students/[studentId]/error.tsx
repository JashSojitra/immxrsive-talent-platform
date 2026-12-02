"use client";

import { launch } from "@/config/launch";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/BrandLogo";
import styles from "@/components/student-profile/student-profile.module.css";

export default function StudentProfileError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className={styles.page}>
      <div className={styles.spatialBackdrop} aria-hidden="true"><span /><span /><span /></div>
      <header className={styles.siteHeader}>
        <BrandLogo className={styles.brand} />
        <nav aria-label="Primary navigation"><Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Talent" : "Showcase"}</Link></nav>
      </header>
      <section className={styles.inquirySection} aria-labelledby="profile-error-title" role="alert">
        <p className={styles.chapter}>Connection interrupted</p>
        <h1 id="profile-error-title" className={`ui-display ${styles.stateTitle}`}>Profile temporarily<br /><em className="ui-display-accent">unavailable.</em></h1>
        <p>We couldn&apos;t load this profile right now. Try the database request again or return to the talent index.</p>
        <div className={styles.stateActions}>
          <button className={styles.inquiryCta} type="button" onClick={reset}>Try again <span aria-hidden="true">↻</span></button>
          <Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Return to talent index" : "See the showcase"}</Link>
        </div>
      </section>
    </main>
  );
}
