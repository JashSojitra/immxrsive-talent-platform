"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { PublicProjectAsset } from "@/db/queries/project-detail";
import { defaultDisplayMode, demoTier, mayEmbedDemo, safeEvidenceUrl } from "@/projects/evidence-url";
import type { DemoPresentation } from "@/projects/demo-presentation";
import { demoAvailabilityMessages } from "@/projects/demo-availability";
import { useSmallScreen, requestFrameFullscreen } from "./demo-frame";
import { EmbeddedDemo } from "./EmbeddedDemo";
import { YouTubeEmbed } from "./YouTubeEmbed";
import { youtubeEmbedUrl } from "@/projects/youtube";
import styles from "./project-demo.module.css";

const WAIT_MS = 10_000;
export function ProjectDemo({ title, assets, demo, autoStart = true }: { title: string; assets: PublicProjectAsset[]; demo?: DemoPresentation; autoStart?: boolean }) {
  const safe = assets.flatMap(a => { const url = safeEvidenceUrl(a.url); return url ? [{ ...a, url }] : []; });
  const unavailable = demo?.availability && demo.availability !== "available" ? demo.availability : null;
  const playable = unavailable ? undefined : safe.find(a => a.type === "playable");
  const videos = safe.filter(a => a.type === "video");
  const sources = safe.filter(a => ["source", "repository"].includes(a.type));
  const fallbacks = safe.filter(a => ["fallback_image", "fallback_video", "fallback_link"].includes(a.type));
  const mode = demo?.displayMode ?? defaultDisplayMode(safe);
  const [session, setSession] = useState(0);
  const [state, setState] = useState<"idle" | "loading" | "loaded" | "waiting" | "stopped" | "external">(mode === "external" && playable ? "external" : "idle");
  const [failedMedia, setFailedMedia] = useState<string[]>([]);
  const [showVideos, setShowVideos] = useState(mode === "video" || Boolean(unavailable));
  const [notice, setNotice] = useState("");
  const [tier, setTier] = useState<"standard" | "trusted">("standard");
  const [quiet, setQuiet] = useState(false);
  const small = useSmallScreen();
  const player = useRef<HTMLIFrameElement>(null); const launch = useRef<HTMLButtonElement>(null); const fallback = useRef<HTMLDivElement>(null);
  const active = ["loading", "loaded", "waiting"].includes(state);
  const embeddable = Boolean(playable) && mode === "embed";
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setState(current => current === "loading" ? "waiting" : current), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [active, session]);
  function start(automatic = false) {
    if (!playable) return;
    if (!mayEmbedDemo(playable.url, window.location.origin)) { setState("external"); return; }
    // The tier is resolved in the browser too, so this origin can never be framed with its own origin.
    setTier(demoTier(playable.url, Boolean(demo?.trusted), window.location.origin));
    setQuiet(automatic); setNotice(""); setSession(n => n + 1); setState("loading");
  }
  function stop() { setState("stopped"); setNotice(""); requestAnimationFrame(() => launch.current?.focus()); }
  // The demo starts by itself when the page opens (not on data saver); Stop / Close still unloads it.
  useEffect(() => {
    // ?autoplay=0 opens the page without starting the demo (also used by tests of the manual launch flow).
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    if (autoStart && embeddable && !unavailable && !saveData && new URLSearchParams(window.location.search).get("autoplay") !== "0") { const raf = requestAnimationFrame(() => start(true)); return () => cancelAnimationFrame(raf); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  async function fullscreen() { if (!(await requestFrameFullscreen(player.current))) setNotice("Full screen is not available on this device. Use Open Externally for the largest view."); }
  const failed = (url: string) => setFailedMedia(previous => previous.includes(url) ? previous : [...previous,url]);
  if (!unavailable && !playable && !videos.length && !sources.length && !fallbacks.length) return null;
  const play = embeddable ? <button className={small ? undefined : styles.primary} onClick={() => start()} ref={launch} disabled={active}>Play Demo / Launch Experience</button> : null;
  const external = playable ? <a className={small || !embeddable ? styles.primaryLink : undefined} href={playable.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open Externally <span className={styles.srOnly}>(new tab)</span></a> : null;
  const actionRow = <div className={styles.actions}>
        {/* On small screens a full browser tab is the better first choice. */}
        {small ? <>{external}{!active && play}</> : <>{!active && play}{external}</>}
        {videos.length ? <button className={mode === "video" && !embeddable ? styles.primary : undefined} onClick={() => setShowVideos(v => !v)}>{showVideos ? "Close video evidence" : "Watch Demo"}</button> : null}
        {sources.map((a,i) => <a key={`${a.url}-${i}`} href={a.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">View Source{sources.length > 1 ? `: ${a.label}` : ""}<span className={styles.srOnly}> (new tab)</span></a>)}
        {fallbacks.length ? <button onClick={() => { fallback.current?.scrollIntoView({ behavior: "auto", block: "start" }); fallback.current?.focus(); }}>View Fallback</button> : null}
      </div>;
  return <section className={styles.section} aria-labelledby="project-demo-title">
    {/* While the demo plays it comes first; the heading stays for screen readers and the links move under the player. */}
    {active ? <h2 id="project-demo-title" className={styles.srOnly}>Play {title}</h2> : <><p className={`ui-eyebrow ${styles.eyebrow}`}>01 / Experience the work</p><h2 id="project-demo-title">A window into<br /><em>the experience.</em></h2>
    <p className={styles.intro}>Choose how to explore {title}. Interactive content starts only when you launch it. Project details and alternate evidence remain available throughout.</p></>}
    {unavailable && <p>{demoAvailabilityMessages[unavailable]} Explore the project details and alternate evidence below.</p>}
    {unavailable === "replaced" && demo?.replacementUrl && <p><a href={demo.replacementUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open replacement build (new tab)</a></p>}
    {!active && actionRow}
    {!unavailable && (embeddable || state === "external") ? <div className={styles.playerShell}>
      <p role="status" aria-live="polite" className={active ? styles.srOnly : styles.state}>{notice || (state === "idle" ? `Ready when you are. No interactive demo has been loaded.${small ? " On a phone, Open Externally usually works best." : ""}` : state === "loading" ? "Loading the demo…" : state === "loaded" ? "Demo is live" : state === "waiting" ? "The demo may be slow, blocked or unsupported. Its availability cannot be confirmed here. Retry, open externally, or use fallback evidence." : state === "external" ? "This experience is available through external launch. Use Open Externally or alternate evidence." : "Demo stopped. Project details and fallback evidence are still available.")}</p>
      {active && playable ? <>
        <EmbeddedDemo key={session} quiet={quiet} frame={player} title={`${title} playable demo`} url={playable.url} tier={tier}
          onLoad={() => setState("loaded")} onError={() => setState("waiting")} />
        <div className={styles.actions}><button onClick={stop}>Stop / Close demo</button><button onClick={() => void fullscreen()}>Fullscreen</button><button onClick={() => start()}>Retry demo</button></div>
        {actionRow}
      </> : embeddable && state !== "idle" ? <div className={styles.actions}><button onClick={() => start()}>Retry demo</button></div> : null}
      <small>Some sites refuse to be shown inside other pages or need features this player does not provide. If the demo is blank or does not respond, use Open Externally. No camera, microphone, location or account access is granted here.</small>
    </div> : null}
    {showVideos ? <div className={styles.mediaGroup}>{videos.map((a,i) => <article className={styles.evidence} key={`${a.url}-${i}`}><h3>{a.label}</h3><p>{a.altText || "Project video evidence. Use the external link if this host does not provide a direct video file."}</p>{youtubeEmbedUrl(a.url) ? <YouTubeEmbed src={youtubeEmbedUrl(a.url)!} title={a.altText || a.label} /> : !failedMedia.includes(a.url) ? <video controls preload="none" playsInline aria-label={a.altText || a.label} onError={() => failed(a.url)} src={a.url} /> : <p role="status">This video could not be played here. The project remains available.</p>}<a href={a.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open video evidence {i + 1} (new tab)</a></article>)}</div> : null}
    {fallbacks.length ? <div className={styles.fallback} ref={fallback} tabIndex={-1} aria-labelledby="fallback-title"><p className={`ui-eyebrow ${styles.eyebrow}`}>Alternate evidence / Always within reach</p><h3 id="fallback-title">Understand the work another way.</h3>
      {fallbacks.map((a,i) => <article key={`${a.url}-${i}`} className={styles.evidence}><h4>{a.label}</h4><p>{a.altText || "Alternate project evidence supplied by the maintainer."}</p>
        {a.type === "fallback_image" && !failedMedia.includes(a.url) ? /* Unoptimized evidence loads directly in the browser, never through a server image proxy. */ <Image unoptimized width={900} height={506} src={a.url} alt={a.altText || a.label} loading="lazy" referrerPolicy="no-referrer" onError={() => failed(a.url)} /> : null}
        {a.type === "fallback_video" && youtubeEmbedUrl(a.url) ? <YouTubeEmbed src={youtubeEmbedUrl(a.url)!} title={a.altText || a.label} /> : null}
        {a.type === "fallback_video" && !youtubeEmbedUrl(a.url) && !failedMedia.includes(a.url) ? <video controls preload="none" playsInline aria-label={a.altText || a.label} src={a.url} onError={() => failed(a.url)} /> : null}
        {failedMedia.includes(a.url) ? <p role="status">This fallback media could not be displayed. Its description, other evidence and project details remain available.</p> : null}
        <a href={a.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open fallback evidence {i + 1} (new tab)</a>
      </article>)}
    </div> : null}
  </section>;
}
