"use client";
import { EmbeddedDemo } from "@/components/project-detail/EmbeddedDemo";
import { ProjectGallery } from "@/components/project-detail/ProjectGallery";
import type { Screenshot } from "@/projects/screenshots-policy";
import { useEffect, useRef, useState } from "react";
import { demoTier, mayEmbedDemo } from "@/projects/evidence-url";
import { requestFrameFullscreen, useSmallScreen } from "@/components/project-detail/demo-frame";
import { demoAvailabilityMessages, type DemoAvailability } from "@/projects/demo-availability";
import { safeAdminUrl } from "./policy";
import type { PublicAdminPresentation } from "./public";
import styles from "@/components/project-detail/project-demo.module.css";
import { YouTubeEmbed } from "@/components/project-detail/YouTubeEmbed";
import { youtubeEmbedUrl } from "@/projects/youtube";
export function AdminExperience({ content: c, trusted = false, availability = "available", replacementUrl, autoStart = true }: { content: PublicAdminPresentation; screenshots?: Screenshot[]; trusted?: boolean; availability?: DemoAvailability; replacementUrl?: string | null; autoStart?: boolean }) {
  const [active, setActive] = useState(false); const [status, setStatus] = useState("");
  const frame = useRef<HTMLIFrameElement>(null); const launch = useRef<HTMLButtonElement>(null);
  const [loaded, setLoaded] = useState(false); const [quiet, setQuiet] = useState(false);
  const live = availability === "available" ? safeAdminUrl(c.liveUrl) : null; 
  const [tier, setTier] = useState<"standard" | "trusted">("standard"); const small = useSmallScreen();
  useEffect(() => {
    if (!active || loaded) return;
    const timer = setTimeout(() => setStatus("This frame may be unavailable or blocked. Open the experience externally or use the fallback below."), 10000);
    return () => clearTimeout(timer);
  }, [active, loaded]);
  const external = (url: string, label: string) => <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{label} (new tab)</a>;
  function start(automatic = false) {
    if (!live) return;
    if (!mayEmbedDemo(live, window.location.origin)) { setStatus("Use an independently hosted origin for embedded experiences. External launch and fallback remain available."); return; }
    setTier(demoTier(live, trusted, window.location.origin));
    setQuiet(automatic);
    setActive(true); setLoaded(false); setStatus("Loading the demo…");
  }
  function stop() { setActive(false); setStatus("Experience closed. Alternate evidence remains available."); requestAnimationFrame(() => launch.current?.focus()); }
  // The demo is the first thing on the page and starts by itself (not on data saver); visitors can still close it.
  useEffect(() => {
    // ?autoplay=0 opens the page without starting the demo (also used by tests of the manual launch flow).
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    if (autoStart && c.demoMode === "embed" && live && !saveData && new URLSearchParams(window.location.search).get("autoplay") !== "0") { const raf = requestAnimationFrame(() => start(true)); return () => cancelAnimationFrame(raf); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  return <section className={styles.section} aria-labelledby="admin-experience-title">
    <h2 id="admin-experience-title" className={styles.srOnly}>Play {c.title}</h2>
    {availability !== "available" && <p>{demoAvailabilityMessages[availability]} Explore the alternate evidence below.</p>}
    {availability === "replaced" && replacementUrl && <p>{external(replacementUrl, "Open replacement build")}</p>}
    {availability === "available" && c.demoMode === "native" && <div className={styles.evidence}><h3>XR / native experience</h3><p>This experience may require a supported device and installed software. It does not run automatically in this browser.</p><p>{c.deviceInfo}</p><p>{c.instructions}</p></div>}
    {!active && <div className={styles.actions}>
      {/* Small screens: the external tab is offered first. */}
      {small && live && c.demoMode !== "static" && external(live, "Launch externally")}
      {c.demoMode === "embed" && live && <button ref={launch} onClick={() => start()} disabled={active}>Launch embedded experience</button>}
      {!small && live && c.demoMode !== "static" && external(live, "Launch externally")}
    </div>}
    {!active && <p role="status" aria-live="polite">{status}</p>}
    {active && live && <EmbeddedDemo quiet={quiet} frame={frame} title={`${c.title} isolated experience`} url={live} tier={tier}
      onLoad={() => { setLoaded(true); setStatus("Demo is live"); }}
      onError={() => { setLoaded(false); setStatus("Experience could not load. Use external launch or fallback evidence."); }} />}
    {/* While the demo plays it is the first thing here; its controls and the new-tab link sit under it. */}
    {active && <p role="status" aria-live="polite" className={styles.srOnly}>{status}</p>}
    {active && live && <div className={styles.actions}><button onClick={stop}>Close experience</button><button onClick={() => { void requestFrameFullscreen(frame.current).then(ok => { if (!ok) setStatus("Fullscreen is unavailable. Use the external launch link."); }); }}>Fullscreen</button>{c.demoMode !== "static" && external(live, "Launch externally")}</div>}
  </section>;
}

/** Video walkthrough, alternate evidence and gallery: shown under the project story, after the demo and its description. */
export function AdminExperienceExtras({ content: c, screenshots = [], availability = "available" }: { content: PublicAdminPresentation; screenshots?: Screenshot[]; availability?: DemoAvailability }) {
  const [failed, setFailed] = useState<string[]>([]);
  const fail = (url: string) => setFailed(v => [...v, url]);
  const video = safeAdminUrl(c.videoUrl);
  const external = (url: string, label: string) => <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{label} (new tab)</a>;
  return <section className={styles.section} aria-label={`More about ${c.title}`}>
    {video && <article className={styles.evidence}><h3>Video walkthrough</h3><p>{c.videoDescription}</p>{youtubeEmbedUrl(video) && <YouTubeEmbed src={youtubeEmbedUrl(video)!} title={`${c.title} video walkthrough`} />}{!youtubeEmbedUrl(video) && /\.(mp4|webm|ogv)(\?|$)/i.test(new URL(video).pathname) && !failed.includes(video) && <video src={video} controls playsInline preload="none" aria-label={`${c.title} video walkthrough`} onError={() => fail(video)} />}{failed.includes(video) && <p>Video unavailable here. Use the external link or fallback narrative.</p>}{external(video, "Watch walkthrough")}</article>}
    <div className={styles.fallback}><h3>Alternate evidence</h3><p>{c.fallbackText || "Read the project narrative and source links below."}</p>{availability === "available" && <p>On mobile or unsupported devices, use the video, gallery and external links. Some hosts block framing; their availability cannot be confirmed by this player.</p>}{safeAdminUrl(c.fallbackUrl) && external(c.fallbackUrl, "Open fallback content")}
      <ProjectGallery images={[...screenshots, ...[...(c.thumbnail ? [{ url: c.thumbnail, alt: c.thumbnailAlt }] : []), ...c.gallery].filter(g => safeAdminUrl(g.url)).map(g => ({ url: g.url, altText: g.alt, caption: g.alt }))]} />
    </div>
  </section>;
}
