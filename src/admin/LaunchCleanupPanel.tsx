"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cleanupLabels, type CleanupCandidate, type CleanupEffect, type CleanupKind, type CleanupPreview } from "./launch-cleanup-policy";
import styles from "./admin.module.css";

type Inventory = { candidates: CleanupCandidate[]; batchId: string | null };
type Result = Inventory & { effects: CleanupEffect[] };
type Command =
  | { action: "preview"; keys: string[] }
  | { action: "remove"; keys: string[]; token: string; confirmation: string }
  | { action: "undo"; batchId: string };

const kinds = Object.keys(cleanupLabels) as CleanupKind[];
const suggestions = (rows: CleanupCandidate[]) => new Set(rows.filter(row => row.suggested).map(row => row.key));

function EffectSummary({ effects }: { effects: CleanupEffect[] }) {
  return <ul>{kinds.map(kind => {
    const count = effects.filter(effect => effect.kind === kind).length;
    return count > 0 && <li key={kind}>{cleanupLabels[kind]} · {count}</li>;
  })}</ul>;
}

export function LaunchCleanupPanel({ initial }: { initial: Inventory }) {
  const [inventory, setInventory] = useState(initial);
  const [selected, setSelected] = useState(() => suggestions(initial.candidates));
  const [preview, setPreview] = useState<CleanupPreview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ action: "remove" | "undo"; effects: CleanupEffect[] } | null>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (preview) previewHeading.current?.focus(); }, [preview]);
  useEffect(() => { if (result) resultHeading.current?.focus(); }, [result]);

  function updateSelection(next: Set<string>) {
    setSelected(next);
    setPreview(null);
    setConfirmation("");
  }

  async function submit(command: Command) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/launch-cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Launch cleanup could not be completed.");
      if (command.action === "preview") {
        setPreview(data as CleanupPreview);
        setConfirmation("");
      } else {
        const outcome = data as Result;
        setInventory(outcome);
        setResult({ action: command.action, effects: outcome.effects });
        updateSelection(new Set());
      }
    } catch (e) {
      if (command.action === "remove") setPreview(null);
      setError(e instanceof Error ? e.message : "Launch cleanup could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p>Review the suggestions and select every record you want to remove from the public site. Preview includes related changes before you confirm.</p>
    {error && <p role="alert" className={styles.notice}>{error}</p>}
    {result && <section className={styles.notice} aria-labelledby="cleanup-result">
      <h2 id="cleanup-result" tabIndex={-1} ref={resultHeading}>
        {result.action === "remove" ? "Cleanup complete" : "Last cleanup restored"}
      </h2>
      <EffectSummary effects={result.effects} />
      <Link href="/">View homepage</Link>
    </section>}
    {inventory.batchId && <button className="ui-button" type="button" disabled={busy}
      onClick={() => void submit({ action: "undo", batchId: inventory.batchId! })}>Undo last cleanup</button>}
    <div className={styles.cleanupActions}>
      <button className="ui-button" type="button" disabled={busy || selected.size === 0}
        onClick={() => void submit({ action: "preview", keys: [...selected] })}>Preview</button>
      <button className="ui-button" type="button" disabled={busy || selected.size === 0}
        onClick={() => updateSelection(new Set())}>Clear selection</button>
      <p role="status">{busy ? "Working…" : `${selected.size} selected`}</p>
    </div>
    {preview && <section className={styles.notice} aria-labelledby="cleanup-preview">
      <h2 id="cleanup-preview" tabIndex={-1} ref={previewHeading}>Cleanup preview</h2>
      <EffectSummary effects={preview.effects} />
      <p>Public pages and APIs will stop listing the affected records. Former URLs will follow the site’s existing unpublished or retired behavior. The previous statuses will be saved in the audit ledger.</p>
      <ul>{preview.effects.map(effect => <li key={effect.key}>{effect.title} · {effect.effect}</li>)}</ul>
      <form className={styles.cleanupActions} onSubmit={event => {
        event.preventDefault();
        if (!busy && confirmation === "REMOVE") void submit({ action: "remove", keys: [...selected], token: preview.token, confirmation });
      }}>
        <label>Type REMOVE to confirm <input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" disabled={busy} /></label>
        <button className="ui-button" type="submit" disabled={busy || confirmation !== "REMOVE"}>Remove from site</button>
      </form>
    </section>}
    {!inventory.candidates.length && <p>No public records are available for cleanup.</p>}
    {kinds.map(kind => {
      const rows = inventory.candidates.filter(row => row.kind === kind);
      if (!rows.length) return null;
      return <section key={kind} aria-labelledby={`cleanup-${kind}`}>
        <h2 id={`cleanup-${kind}`}>{cleanupLabels[kind]}</h2>
        <div className={styles.scroll} tabIndex={0} role="region" aria-labelledby={`cleanup-${kind}`}>
          <table className={styles.cleanupTable}>
            <thead><tr>{["Select", "Name or title", "Created", "Created by", "Linked account", "Status", "Why suggested"].map(label =>
              <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.key}>
              <td><input type="checkbox" aria-label={`Select ${row.title}`} checked={selected.has(row.key)} disabled={busy} onChange={event => {
                const next = new Set(selected);
                if (event.target.checked) next.add(row.key);
                else next.delete(row.key);
                updateSelection(next);
              }} /></td>
              <th scope="row">{row.title}</th>
              <td>{row.createdAt ? <time dateTime={row.createdAt}>{row.createdAt.slice(0, 10)}</time> : "Unavailable"}</td>
              <td>{row.creator ?? "Unavailable"}</td>
              <td>{row.linked ? "Yes" : "No"}</td>
              <td>{row.status}</td>
              <td><span className={styles.status}>{row.reason}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>;
    })}
  </>;
}
