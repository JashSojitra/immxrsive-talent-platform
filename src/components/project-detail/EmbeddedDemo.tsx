"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { CollaborationLink } from "@/components/layout/CollaborationLink";
import { DEMO_ALLOW, DEMO_SANDBOX, type DemoTier } from "@/projects/evidence-url";
import styles from "./project-demo.module.css";

export const COLLABORATION_DELAY_MS = 10_000;

type Props = {
  title: string;
  url: string;
  tier: DemoTier;
  frame: RefObject<HTMLIFrameElement | null>;
  promptedRef: RefObject<boolean>;
  onLoad: () => void;
  onError: () => void;
};

export function EmbeddedDemo({ title, url, tier, frame, promptedRef, onLoad, onError }: Props) {
  const region = useRef<HTMLElement>(null);
  const popup = useRef<HTMLElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [delayElapsed, setDelayElapsed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const showPopup = loaded && delayElapsed && !dismissed;

  useEffect(() => {
    const element = region.current;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "instant" : "smooth" });
    const timer = window.setTimeout(() => setDelayElapsed(!promptedRef.current), COLLABORATION_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [promptedRef]);

  useEffect(() => {
    if (!showPopup) return;
    promptedRef.current = true;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) dismiss();
    }
    function dismiss() {
      if (popup.current?.contains(document.activeElement)) region.current?.focus({ preventScroll: true });
      setDismissed(true);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showPopup, promptedRef]);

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
        onLoad={() => { setLoaded(true); onLoad(); }}
        onError={() => { setLoaded(false); onError(); }}
      />
    </div>
    {showPopup && createPortal(
      <aside className={styles.collaborationPopup} ref={popup} aria-label="Industry collaboration">
        <p role="status">Like what you see? Propose a collaboration with ImmXrsive</p>
        <CollaborationLink className="ui-button ui-button-primary" />
        <button type="button" aria-label="Close collaboration prompt" onClick={() => {
          region.current?.focus({ preventScroll: true });
          setDismissed(true);
        }}>×</button>
      </aside>,
      document.body,
    )}
  </section>;
}
