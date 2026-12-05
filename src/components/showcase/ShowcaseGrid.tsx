"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import styles from "./showcase.module.css";

export type ShowcaseItem = {
  id: string; title: string; domain: string; description: string;
  poster?: { url: string; alt: string };
  preview: { videoUrl: string | null; qrUrl: string | null; qrCaption: string; summary: string };
};

/** Footage plays only while its card is on screen, never for reduced motion or data saver. */
function Footage({ src, poster, title }: { src: string; poster?: string; title: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      || Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    if (still || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void element.play().catch(() => undefined);
      else element.pause();
    }, { threshold: 0.35 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <video ref={video} className={styles.media} src={src} poster={poster} muted loop playsInline preload="none" aria-label={`${title}: footage of the demo`} />;
}

export function ShowcaseGrid({ items }: { items: ShowcaseItem[] }) {
  return <ul className={styles.grid} aria-label="Showcase projects">
    {items.map((item, index) => <li key={item.id} className={styles.card}>
      <div className={styles.mediaFrame}>
        {item.preview.videoUrl
          ? <Footage src={item.preview.videoUrl} poster={item.poster?.url} title={item.title} />
          : item.poster
            // eslint-disable-next-line @next/next/no-img-element -- directory thumbnails are already resized by /media
            ? <img className={styles.media} src={item.poster.url} alt={item.poster.alt} loading={index < 2 ? "eager" : "lazy"} />
            : <span className={styles.placeholder} aria-hidden="true">{item.title.charAt(0)}</span>}
        {item.preview.qrUrl ? <figure className={styles.qr}>
          {/* eslint-disable-next-line @next/next/no-img-element -- small SVG served by the hub */}
          <img src={item.preview.qrUrl} alt={`QR code to open ${item.title} on a phone`} width={96} height={96} />
          <figcaption>{item.preview.qrCaption}</figcaption>
        </figure> : null}
      </div>
      <div className={styles.copy}>
        <p className={`ui-eyebrow ${styles.domain}`}>{item.domain}</p>
        <h2 className={styles.title}>
          {/* The link stretches over the whole card, so one click anywhere opens the project. */}
          <Link href={`/projects/${encodeURIComponent(item.id)}`} className={styles.link}>{item.title}</Link>
        </h2>
        <p className={styles.description}>{item.preview.summary || item.description}</p>
        <span className={styles.cta} aria-hidden="true">Play the demo ↗</span>
      </div>
    </li>)}
  </ul>;
}
