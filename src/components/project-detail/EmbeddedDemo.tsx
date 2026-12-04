"use client";

import { useEffect, useRef, type RefObject } from "react";
import { DEMO_ALLOW, DEMO_SANDBOX, type DemoTier } from "@/projects/evidence-url";
import styles from "./project-demo.module.css";

type Props = {
  title: string;
  url: string;
  tier: DemoTier;
  frame: RefObject<HTMLIFrameElement | null>;
  onLoad: () => void;
  onError: () => void;
};

/** The playable demo in a screen-shaped frame: 16:9 on wider screens, 9:16 on phones. */
export function EmbeddedDemo({ title, url, tier, frame, onLoad, onError }: Props) {
  const region = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = region.current;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "instant" : "smooth" });
  }, []);

  return <section ref={region} className={styles.demoRegion} tabIndex={-1} aria-label={title}>
    <p className={styles.scrollHint}>
      <span>Cursor inside the demo scrolls the demo · Outside scrolls the page</span>
      <span>Drag inside the demo to use it · Swipe outside to scroll the page</span>
    </p>
    <div className={styles.frameGroup}>
      <span className={styles.scrollingLabel}>Scrolling the demo</span>
      <iframe
        ref={frame} title={title} src={url} className={styles.frame}
        sandbox={DEMO_SANDBOX[tier]} referrerPolicy="no-referrer"
        allow={DEMO_ALLOW[tier]} allowFullScreen={tier === "trusted"}
        onLoad={onLoad}
        onError={onError}
      />
    </div>
  </section>;
}
