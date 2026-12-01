"use client";
import { useRef, useState } from "react";
import { DEMO_ALLOW, DEMO_SANDBOX, type DemoTier } from "@/projects/evidence-url";
import { requestFrameFullscreen } from "@/components/project-detail/demo-frame";
import demo from "@/components/project-detail/project-demo.module.css";
import styles from "./project-editor.module.css";

type Result = { outcome: "embeddable" | "refused" | "error"; tier: DemoTier; blockedBy?: string; problem?: string; status?: number; finalUrl?: string };
const problems: Record<string, string> = {
  "invalid-url": "This doesn't look like a web address. It should start with https://",
  "not-public": "This link isn't a public website, so visitors couldn't open it. Use the address of your deployed site.",
  "own-site": "This is an ImmXrsive page. Use the address of your own deployed project instead.",
  unreachable: "We couldn't reach this site. Open the link in a new tab to check it works, then try again.",
  "http-error": "The site answered with an error",
  "too-many-redirects": "This link keeps redirecting. Open it in a new tab and copy the final address from the address bar.",
};

/** Tries a live demo URL the way visitors would see it, and explains the result in plain words. */
export function EmbedTester({ url, projectId, disabled = false, idPrefix = "embed-test" }: { url: string; projectId?: string; disabled?: boolean; idPrefix?: string }) {
  const [result, setResult] = useState<Result | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false); const [loaded, setLoaded] = useState(false); const [tested, setTested] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const testButton = useRef<HTMLButtonElement>(null);
  function closePreview() {
    setPreview(false);
    requestAnimationFrame(() => testButton.current?.focus());
  }
  async function test() {
    setBusy(true); setError(""); setResult(null); setPreview(false); setLoaded(false);
    try {
      const response = await fetch("/api/v1/embed-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim(), ...(projectId ? { projectId } : {}) }) });
      const body = await response.json();
      if (!response.ok) { setError(body.error?.message ?? "The link could not be tested. Try again."); return; }
      setResult(body); setTested(url.trim()); setPreview(body.outcome === "embeddable");
    } catch { setError("The link could not be tested. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const stale = Boolean(result) && tested !== url.trim();
  return <section className={styles.card} aria-labelledby={`${idPrefix}-title`}>
    <h3 id={`${idPrefix}-title`}>Test embed</h3>
    <p>Check whether your live demo can be shown inside ImmXrsive before you publish. Nothing is saved.</p>
    <div className={styles.actions}><button ref={testButton} type="button" disabled={disabled || busy || !url.trim()} onClick={() => void test()}>{busy ? "Testing…" : "Test embed"}</button>
      {url.trim() && /^https:\/\//i.test(url.trim()) ? <a href={url.trim()} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open in a new tab</a> : null}</div>
    <div role="status" aria-live="polite">
      {error ? <p>{error}</p> : null}
      {stale ? <p>The link changed. Test it again to see the new result.</p> : null}
      {result && !stale ? result.outcome === "embeddable" ? <>
        <p><strong>It can be embedded.</strong> This site allows ImmXrsive to show it. {result.tier === "trusted" ? "It will use the full player, which staff turned on for this exact link." : "It will use the standard player."}</p>
        <p>Use the preview below the way a visitor would. If it stays blank, shows an error, or buttons do nothing, set <em>How visitors see your demo</em> to <em>External — open it in a new tab</em>. {result.tier === "standard" ? "Sites that remember things in the browser or open sign-in windows may need the full player — ask staff, or use a new tab." : ""}</p>
        {loaded ? <p>The preview finished loading.</p> : null}
      </> : result.outcome === "refused" ? <>
        <p><strong>This site refuses to be shown inside other websites.</strong> Its settings block framing, so it will appear blank inside ImmXrsive.</p>
        <p>What to do: set <em>How visitors see your demo</em> to <em>External — open it in a new tab</em>. Visitors still get a working button. If you built the site yourself, you can allow ImmXrsive to show it; the guide explains how.</p>
      </> : <p>{problems[result.problem ?? ""] ?? "The link could not be tested."}{result.problem === "http-error" ? ` (${result.status}). Check the address is correct and the site is deployed.` : ""}</p> : null}
    </div>
    {preview && result && !stale ? <div>
      <iframe ref={frame} title="Embed test preview" src={tested} className={demo.frame} sandbox={DEMO_SANDBOX[result.tier]} allow={DEMO_ALLOW[result.tier]} allowFullScreen={result.tier === "trusted"} referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} />
      <div className={styles.actions}><button type="button" onClick={closePreview}>Close preview</button><button type="button" onClick={() => void requestFrameFullscreen(frame.current)}>Fullscreen preview</button></div>
    </div> : null}
  </section>;
}
