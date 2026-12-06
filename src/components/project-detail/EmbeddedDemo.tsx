"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { DEMO_ALLOW, DEMO_SANDBOX, type DemoTier } from "@/projects/evidence-url";
import styles from "./project-demo.module.css";

type Props = {
  title: string;
  url: string;
  tier: DemoTier;
  frame: RefObject<HTMLIFrameElement | null>;
  onLoad: () => void;
  onError: () => void;
  /** Started automatically when the page opened: stay put instead of scrolling to and focusing the player. */
  quiet?: boolean;
};

/** The playable demo in a screen-shaped frame: 16:9 on wider screens, 9:16 on phones. */
export function EmbeddedDemo({ title, url, tier, frame, onLoad, onError, quiet = false }: Props) {
  const region = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (quiet) return;
    const element = region.current;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "instant" : "smooth" });
  }, [quiet]);

  // A cross-origin demo cannot report download progress, so show honest activity and elapsed time until it loads.
  useEffect(() => {
    if (ready) return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [ready]);

  return <section ref={region} className={styles.demoRegion} tabIndex={-1} aria-label={title}>
    <p className={styles.scrollHint}>
      <span>Cursor inside the demo scrolls the demo · Outside scrolls the page</span>
      <span>Drag inside the demo to use it · Swipe outside to scroll the page</span>
    </p>
    <div className={styles.frameGroup} aria-busy={!ready} data-demo-player="">
      <span className={styles.scrollingLabel}>Scrolling the demo</span>
      <iframe
        ref={frame} title={title} src={url} className={styles.frame}
        sandbox={DEMO_SANDBOX[tier]} referrerPolicy="no-referrer"
        allow={DEMO_ALLOW[tier]} allowFullScreen={tier === "trusted"}
        onLoad={() => { setReady(true); onLoad(); }}
        onError={onError}
      />
      {!ready && <div className={styles.loadingOverlay} role="progressbar" aria-label={`Loading ${title}`} aria-valuetext={`Loading, ${seconds} seconds so far`}>
        <span className={styles.loadingBar} aria-hidden="true"><span /></span>
        <strong>Loading the demo… {seconds > 0 ? `${seconds}s` : ""}</strong>
        <small>{seconds >= 5 ? "Large 3D demos can take a few more seconds on slower connections." : "Downloading 3D content."}</small>
      </div>}
    </div>
  </section>;
}
