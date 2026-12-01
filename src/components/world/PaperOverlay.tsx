import { useEffect, useRef, useState } from "react";
import { formatPaperDate, type NewsPaper } from "@/updates/world-content";
import { paperAction } from "./paper-message";
import styles from "./world.module.css";

export function PaperOverlay({ paper, staticView, onClose, onRead }: {
  paper: NewsPaper;
  staticView: boolean;
  onClose: () => void;
  onRead: (href: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [channel] = useState(() => Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"));
  const params = new URLSearchParams({
    category: paper.category, date: formatPaperDate(paper.date), headline: paper.title,
    excerpt: paper.excerpt.slice(0, 400), href: paper.href, channel,
  });
  if (staticView) params.set("static", "");

  const focusReader = () => {
    frame.current?.focus();
    // The document has an opaque origin. It checks the parent's window and origin.
    frame.current?.contentWindow?.postMessage({ type: "immxrsive:paper-focus" }, "*");
  };

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const action = paperAction(event, frame.current?.contentWindow ?? null, channel, paper.href);
      if (action === "close") onClose();
      if (action === "read") onRead(paper.href);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [channel, onClose, onRead, paper.href]);

  return (
    <dialog ref={dialog} className={styles.paperDialog} aria-label={paper.title}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => {
        if (event.key === "Escape") event.stopPropagation();
        if (event.key === "Tab") { event.preventDefault(); focusReader(); }
      }}>
      <iframe ref={frame} className={styles.shelfFrame} src={`/world/news-paper.html?${params}`}
        title="The XR Times" onLoad={focusReader} sandbox="allow-scripts" />
    </dialog>
  );
}
