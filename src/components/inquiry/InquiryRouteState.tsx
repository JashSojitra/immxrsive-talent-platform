"use client";

import { launch } from "@/config/launch";
import Link from "next/link";

import styles from "./inquiry.module.css";

export function InquiryUnavailable() {
  return (
    <InquiryStateShell>
      <section className={styles.stateSection} aria-labelledby="inquiry-unavailable-title">
        <p className={`ui-eyebrow ${styles.eyebrow}`}>404 / Context unavailable</p>
        <h1 id="inquiry-unavailable-title" className="ui-display">Inquiry source<br /><em className="ui-display-accent">not available.</em></h1>
        <p>The requested public student or project could not be used for an inquiry.</p>
        <div className={styles.stateActions}><Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Return to talent index" : "See the showcase"}</Link></div>
      </section>
    </InquiryStateShell>
  );
}

export function InquiryRouteError({ reset }: { reset: () => void }) {
  return (
    <InquiryStateShell>
      <section className={styles.stateSection} aria-labelledby="inquiry-error-title" role="alert">
        <p className={`ui-eyebrow ${styles.eyebrow}`}>Connection interrupted</p>
        <h1 id="inquiry-error-title" className="ui-display">Inquiry temporarily<br /><em className="ui-display-accent">unavailable.</em></h1>
        <p>We couldn&apos;t validate this inquiry context. Try again or return to the talent index.</p>
        <div className={styles.stateActions}>
          <button type="button" onClick={reset}>Try again</button>
          <Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Return to talent index" : "See the showcase"}</Link>
        </div>
      </section>
    </InquiryStateShell>
  );
}

function InquiryStateShell({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.spatialBackdrop} aria-hidden="true"><span /><span /><span /></div>
      <header className={styles.siteHeader}>
        <nav aria-label="Breadcrumb"><Link href={launch.showTalent ? "/talent" : "/showcase"}>{launch.showTalent ? "Talent" : "Showcase"}</Link></nav>
      </header>
      {children}
    </main>
  );
}
