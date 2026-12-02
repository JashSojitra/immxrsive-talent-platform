"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./updates.module.css";

export function ReadingProgress({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const articleBody = body.current;
    const bar = fill.current;
    if (!articleBody || !bar) return;

    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      const { bottom, height } = articleBody.getBoundingClientRect();
      const viewport = document.documentElement.clientHeight;
      // Short articles fill as they enter view. Longer ones finish when the last line is visible.
      const distance = Math.max(height - viewport, Math.min(height, viewport / 2), 1);
      const progress = height ? Math.max(0, Math.min(1, 1 - (bottom - viewport) / distance)) : 0;
      bar.style.transform = `scaleX(${progress})`;
    };
    const schedule = () => {
      frame ??= requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(articleBody);
    observer.observe(document.body);
    bar.hidden = false;
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);

  return <>
    <div ref={fill} className={styles.readingProgress} aria-hidden="true" hidden />
    <div ref={body}>{children}</div>
  </>;
}
