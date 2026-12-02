"use client";

import admin from "./admin.module.css";
import { useRef, useState } from "react";
import type { LegacyImportReport } from "@/fixtures/legacy-import";
import styles from "@/components/project-editor/project-editor.module.css";

const entities = ["students", "projects", "companies", "collaborations"] as const;

export function LegacyImportPanel() {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [report, setReport] = useState<LegacyImportReport>();
  const [message, setMessage] = useState("");
  const [operation, setOperation] = useState<"preview" | "import">();
  const pending = useRef(false);
  const busy = operation !== undefined;

  async function submit(dryRun: boolean) {
    if (pending.current || !file || (!dryRun && preview === undefined)) return;
    pending.current = true;
    setOperation(dryRun ? "preview" : "import");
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
          const failure = await response.json();
          const details = failure.error?.details?.map((detail: { field: string; message: string }) => `${detail.field || "Export"} — ${detail.message}`).join(" ");
          throw new Error(details || "Check the legacy export format and run a new preview.");
        }
        if (response.status === 413) throw new Error("Choose a smaller JSON export.");
        if (response.status === 401 || response.status === 403) throw new Error("Sign in with an administrator account to import.");
        throw new Error("The legacy import could not run. Check the import diagnostics and try again.");
      }
      setReport(await response.json() as LegacyImportReport);
      setPreview(dryRun ? source : undefined);
    } catch (error) {
      setMessage(`${dryRun ? "Dry run failed" : "Import failed"} — ${error instanceof Error ? error.message : "Try again."}`);
    } finally {
      pending.current = false;
      setOperation(undefined);
    }
  }

  const totals = report && entities.reduce((total, entity) => ({
    created: total.created + report.counts[entity].created,
    updated: total.updated + report.counts[entity].updated,
    skipped: total.skipped + report.counts[entity].skipped,
  }), { created: 0, updated: 0, skipped: 0 });

  const findings = report ? report.issues.length + report.validation.duplicate_student_candidates.length
    + report.validation.broken_references.length : 0;
  const summary = report && totals && (report.dryRun
    ? `Dry run complete. Would create ${totals.created}, update ${totals.updated}, and skip ${totals.skipped}. Errors and warnings ${findings}.`
    : `Import complete. Created ${totals.created}, updated ${totals.updated}, skipped ${totals.skipped}. Errors and warnings ${findings}.`);

  return <section className={styles.card}>
    <p>Choose a legacy JSON export and review the dry-run report before importing.</p>
    <label>Legacy export <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
      setFile(event.target.files?.[0]);
      setPreview(undefined);
      setReport(undefined);
      setMessage("");
    }} /></label>
    <div className={styles.actions}>
      <button type="button" onClick={() => void submit(true)} disabled={!file || busy}>{operation === "preview" ? "Checking export…" : "Dry run"}</button>
      <button type="button" onClick={() => void submit(false)} disabled={preview === undefined || busy}>{operation === "import" ? "Importing…" : "Import"}</button>
    </div>
    <p role="status">{operation === "preview" ? "Checking the legacy export…" :
      operation === "import" ? "Importing the legacy export…" :
        summary}</p>
    {message && <p role="alert">{message}</p>}
    {report && <section aria-label="Legacy import report">
      <h2>{report.dryRun ? "Dry-run report" : "Import report"}</h2>
      <p>Conflict counts identify records with a review finding, including records eligible for import.</p>
      <div className={admin.scroll} tabIndex={0} role="region" aria-label="Legacy import counts">
        <table>
          <thead><tr><th scope="col">Records</th><th scope="col">Source</th><th scope="col">Created</th><th scope="col">Updated</th><th scope="col">Skipped</th><th scope="col">Conflicts</th></tr></thead>
          <tbody>{entities.map(entity => {
            const count = report.counts[entity];
            return <tr key={entity}>
              <th scope="row">{entity}</th><td>{report.validation.source_counts[entity]}</td>
              <td>{count.created}</td><td>{count.updated}</td><td>{count.skipped}</td><td>{count.conflict}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <h3>Errors and warnings</h3>
      <p>Skipped records can include unchanged records and duplicates.</p>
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
