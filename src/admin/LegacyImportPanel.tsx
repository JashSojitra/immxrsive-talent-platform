"use client";

import admin from "./admin.module.css";
import { useState } from "react";
import type { LegacyImportReport } from "@/fixtures/legacy-import";
import styles from "@/components/project-editor/project-editor.module.css";

export function LegacyImportPanel() {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [report, setReport] = useState<LegacyImportReport>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(dryRun: boolean) {
    if (!file || (!dryRun && preview === undefined)) return;
    setBusy(true);
    setMessage("");
    setReport(undefined);
    if (dryRun) setPreview(undefined);
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("Choose a JSON export smaller than 2 MB.");
      const source = dryRun ? await file.text() : preview!;
      let data: unknown;
      try {
        data = JSON.parse(source);
      } catch {
        throw new Error("Choose a valid JSON export.");
      }
      const response = await fetch("/api/admin/imports/legacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun, source: data }),
      });
      if (!response.ok) {
        if (response.status === 422) {
          const failure = await response.json() as { error?: { details?: { field: string }[] } };
          const fields = failure.error?.details?.map(detail => detail.field || "export").join(", ");
          throw new Error(fields ? `Check these fields in the legacy export: ${fields}.` : "Check the legacy export format.");
        }
        if (response.status === 413) throw new Error("Choose a smaller JSON export.");
        if (response.status === 401 || response.status === 403) throw new Error("Sign in with an administrator account to import.");
        throw new Error("Legacy import failed. Check the database connection and migrations.");
      }
      setReport(await response.json() as LegacyImportReport);
      setPreview(dryRun ? source : undefined);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Legacy import failed.");
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.card}>
    <p>Choose a legacy JSON export and review the dry-run report before importing.</p>
    <label>Legacy export <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
      setFile(event.target.files?.[0]);
      setPreview(undefined);
      setReport(undefined);
      setMessage("");
    }} /></label>
    <div className={styles.actions}>
      <button type="button" onClick={() => void submit(true)} disabled={!file || busy}>Dry run</button>
      <button type="button" onClick={() => void submit(false)} disabled={preview === undefined || busy}>Import</button>
    </div>
    {busy && <p role="status">Processing legacy export…</p>}
    {message && <p role="alert">{message}</p>}
    {report && <section aria-label="Legacy import report" aria-live="polite">
      <h2>{report.dryRun ? "Dry-run report" : "Import report"}</h2>
      <p>Conflict counts identify records with a review finding, including records eligible for import.</p>
      <div className={admin.scroll} tabIndex={0} role="region" aria-label="Legacy import counts">
        <table>
          <thead><tr><th scope="col">Records</th><th scope="col">Source</th><th scope="col">Created</th><th scope="col">Updated</th><th scope="col">Skipped</th><th scope="col">Conflicts</th></tr></thead>
          <tbody>{(["students", "projects", "companies", "collaborations"] as const).map(entity => {
            const count = report.counts[entity];
            return <tr key={entity}>
              <th scope="row">{entity}</th><td>{report.validation.source_counts[entity]}</td>
              <td>{count.created}</td><td>{count.updated}</td><td>{count.skipped}</td><td>{count.conflict}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <h3>Validation findings</h3>
      <ul>
        {report.validation.duplicate_student_candidates.map(row => <li key={row.legacy_id}>
          {row.legacy_id} may duplicate {row.possible_duplicate_of} ({row.reason}).
        </li>)}
        {report.validation.broken_references.map((row, index) => <li key={index}>
          {row.project_legacy_id} references missing student {row.student_legacy_id}.
        </li>)}
        {report.issues.map((issue, index) => <li key={`issue-${index}`}>
          {issue.legacy_id} ({issue.entity}) · {issue.code.replaceAll("_", " ")}
          {issue.reference && ` (${issue.reference})`}
        </li>)}
        <li>Unclaimed profiles in the source reconciliation list: {report.validation.unclaimed_profiles.join(", ") || "none"}.</li>
      </ul>
      <details>
        <summary>Full JSON report</summary>
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(report, null, 2)}</pre>
      </details>
    </section>}
  </section>;
}
