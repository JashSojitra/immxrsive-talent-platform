import { YOUTUBE_ALLOW } from "@/projects/youtube";
import styles from "./project-demo.module.css";

export function YouTubeEmbed({ src, title }: { src: string; title: string }) {
  return <div className={styles.youtube}>
    <iframe src={src} title={title} allow={YOUTUBE_ALLOW} allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
  </div>;
}
