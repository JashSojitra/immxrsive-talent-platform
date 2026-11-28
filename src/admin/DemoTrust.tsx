"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmbedTester } from "@/components/project-editor/EmbedTester";
import styles from "@/components/project-editor/project-editor.module.css";
import admin from "./admin.module.css";

type Row = { projectId: string; title: string; origin: string; published: boolean; url: string; trusted: boolean; trustable: boolean; events: Array<{ action: string; note: string; demoUrl: string; actor: string; createdAt: string }> };
const actions: Record<string, string> = { granted: "Full player enabled", revoked: "Full player disabled", auto_reset: "Reset after URL change" };

export function DemoTrust({ rows, canEdit }: { rows: Row[]; canEdit: boolean }) {
  if (!rows.length) return <p>No project has a live demo URL yet.</p>;
  return <div>{rows.map(row => <TrustRow key={row.projectId} row={row} canEdit={canEdit} />)}</div>;
}

function TrustRow({ row, canEdit }: { row: Row; canEdit: boolean }) {
  const router = useRouter(); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  async function change(trusted: boolean) {
    if (trusted && !window.confirm(`Enable the full player for ${row.url}? Only do this after reviewing the site yourself.`)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/demo-trust", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: row.projectId, trusted, expectedUrl: row.url, note }) });
      const body = await response.json();
      if (!response.ok) { setMessage(body.error?.details?.[0]?.message ?? body.error?.message ?? "The change could not be saved."); return; }
      setMessage(trusted ? "Full player enabled for this exact URL." : "Back to the standard player."); setNote(""); router.refresh();
    } catch { setMessage("The change could not be saved. Try again."); } finally { setBusy(false); }
  }
  const id = `trust-${row.projectId}`;
  return <article className={styles.card} aria-labelledby={`${id}-title`}>
    <p className={`ui-eyebrow ${styles.eyebrow}`}>{row.origin === "admin" ? "Staff-managed" : "Student project"} / {row.published ? "Published" : "Not published"} / {row.trusted ? "Full player" : "Standard player"}</p>
    <h2 id={`${id}-title`}><Link href={row.origin === "admin" ? `/admin/projects/${row.projectId}/edit` : `/projects/${row.projectId}`}>{row.title}</Link></h2>
    <p>Demo URL: <a href={row.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{row.url}</a></p>
    <EmbedTester idPrefix={`${id}-test`} url={row.url} projectId={row.projectId} />
    {!row.trustable ? <p>This URL always uses the standard player (it is an ImmXrsive page, a course fixture, or not a public HTTPS site).</p> : canEdit ? <div>
      <label htmlFor={`${id}-note`}>Reason for this change (recorded in the audit log)</label>
      <textarea id={`${id}-note`} rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} />
      <div className={styles.actions}>{row.trusted
        ? <button type="button" disabled={busy || !note.trim()} onClick={() => void change(false)}>Use standard player</button>
        : <button type="button" disabled={busy || !note.trim()} onClick={() => void change(true)}>Enable full player for this URL</button>}</div>
    </div> : <p>Your curator role can review demos. Changing player access requires XR admin or platform super admin access.</p>}
    <p role="status" aria-live="polite">{message}</p>
    {row.events.length ? <details className={admin.advancedCredit}><summary>Player access history</summary><ul>{row.events.map((e, i) => <li key={i}>{new Date(e.createdAt).toLocaleString()} — {actions[e.action] ?? e.action} by {e.actor}: {e.note} ({e.demoUrl})</li>)}</ul></details> : null}
  </article>;
}
