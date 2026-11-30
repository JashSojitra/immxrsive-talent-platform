"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { mergeChoices } from "./record-merge";
import type { recoveryProjects } from "./maintainer-recovery";
import type { MergeKind } from "@/db/queries/merged-record";
import styles from "@/components/project-editor/project-editor.module.css";

type Choices = Awaited<ReturnType<typeof mergeChoices>>;
type Preview = { survivor: string; duplicate: string; relationships: Record<string, string[]> };
type MergePreview = { preview: Preview; revision: string };
type Saved = { saved: true };

async function submit<T>(endpoint: string, command: object): Promise<T> {
  const response = await fetch(`/api/admin/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(result?.error?.message ?? "The operation could not be completed.");
  }
  return response.json() as Promise<T>;
}

export function MergeDuplicates({ choices }: { choices: Choices }) {
  const router = useRouter();
  const [kind, setKind] = useState<MergeKind>("students");
  const [plan, setPlan] = useState<MergePreview & { survivorId: string; duplicateId: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const endpoint = "merge-duplicates";
  const rows = choices[kind];

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const survivorId = String(fields.get("survivorId"));
    const duplicateId = String(fields.get("duplicateId"));
    setBusy(true);
    setError("");
    setMessage("");
    setPlan(undefined);
    try {
      const result = await submit<MergePreview>(endpoint, { action: "preview", kind, survivorId, duplicateId });
      setPlan({ ...result, survivorId, duplicateId });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The preview could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  async function merge() {
    if (!plan) return;
    setBusy(true);
    setError("");
    try {
      const { survivorId, duplicateId, revision } = plan;
      await submit<{ merged: true }>(endpoint, { action: "merge", kind, survivorId, duplicateId, revision });
      setMessage(`Merged ${plan.preview.duplicate} into ${plan.preview.survivor}.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The merge could not be saved.");
    } finally {
      setPlan(undefined);
      setBusy(false);
    }
  }

  return <>
    <p>Choose the record to keep. The duplicate will redirect to it.</p>
    <form className={styles.card} onSubmit={preview} onChange={() => setPlan(undefined)}>
      <fieldset disabled={busy}>
        <label>Record type <select value={kind} onChange={event => setKind(event.target.value === "companies" ? "companies" : "students")}>
          <option value="students">Legacy student portfolios</option>
          <option value="companies">Companies</option>
        </select></label>
        <div key={kind}>
          {([{ name: "survivorId", label: "Survivor" }, { name: "duplicateId", label: "Duplicate" }]).map(field =>
            <label key={field.name}>{field.label} <select name={field.name} defaultValue="" required>
              <option value="">Select a record</option>
              {rows.map(row => <option key={row.id} value={row.id}>{row.name} · {row.status} · {row.id}</option>)}
            </select></label>
          )}
        </div>
        <button className="ui-button" type="submit">Preview merge</button>
      </fieldset>
    </form>
    {plan && <section className={styles.card} aria-labelledby="merge-preview">
      <h2 id="merge-preview">Merge {plan.preview.duplicate} into {plan.preview.survivor}</h2>
      <dl>{Object.entries(plan.preview.relationships).map(([label, ids]) => <div key={label}>
        <dt>{label} ({ids.length})</dt>
        {ids.length > 0 && <dd><ul>{ids.map(id => <li key={id}>{id}</li>)}</ul></dd>}
      </div>)}</dl>
      <button className="ui-button ui-button-primary" type="button" disabled={busy} onClick={() => void merge()}>Confirm merge</button>
    </section>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </>;
}

export function MaintainerRecovery({ projects }: { projects: Awaited<ReturnType<typeof recoveryProjects>> }) {
  const router = useRouter();
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const selected = projects.find(project => project.id === projectId);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await submit<Saved>("maintainer-recovery", {
        projectId: selected.id, version: selected.version,
        targetUserId: fields.get("targetUserId"), reason: fields.get("reason"),
      });
      form.reset();
      setProjectId("");
      setMessage(`Assigned a new maintainer to ${selected.title}.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The maintainer could not be assigned.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p>Use this form when a student project’s current maintainer is unavailable. Ask the accepted contributor or verified student for their account reference from the student dashboard.</p>
    <form className={styles.card} onSubmit={save}>
      <fieldset disabled={busy}>
        <label>Project <select required value={projectId} onChange={event => setProjectId(event.target.value)}>
          <option value="">Select a project</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.title} · {project.id}</option>)}
        </select></label>
        {selected && <p>Current maintainer <code>{selected.maintainer}</code></p>}
        <label>New maintainer account reference <input name="targetUserId" required maxLength={128} /></label>
        <label>Reason for recovery <textarea name="reason" required maxLength={2000} /></label>
        <button className="ui-button ui-button-primary" type="submit">Assign maintainer</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </>;
}
