"use client";

import { useId, useState, type FormEvent } from "react";
import { DEMO_AVAILABILITIES, type DemoAvailability, type DemoAvailabilitySettings } from "@/projects/demo-availability";
import styles from "./project-editor.module.css";

export function DemoAvailabilityEditor({ projectId, initial }: { projectId: string; initial: DemoAvailabilitySettings }) {
  const id = useId();
  const [availability, setAvailability] = useState(initial.availability);
  const [replacement, setReplacement] = useState(initial.replacementUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [replacementError, setReplacementError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    setReplacementError("");
    try {
      const response = await fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/demo-availability`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ availability, replacementUrl: availability === "replaced" ? replacement.trim() || null : null }),
      });
      const body = await response.json() as { error?: { code?: string; message?: string; details?: Array<{ field: string; message: string }> } };
      if (!response.ok) {
        const issue = body.error?.details?.find(detail => detail.field === "replacementUrl");
        if (issue || body.error?.code === "INVALID_REPLACEMENT") {
          setReplacementError(issue?.message ?? body.error?.message ?? "Check the replacement URL.");
        } else setError(body.error?.message ?? "Demo availability could not be saved.");
        return;
      }
      setNotice("Demo availability saved.");
    } catch {
      setError("Demo availability could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form className={styles.section} onSubmit={save} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>Demo availability</h2>
    <p>Changing availability keeps the project, original build URL and project history.</p>
    <label htmlFor={`${id}-state`}>Build state</label>
    <select id={`${id}-state`} value={availability} onChange={event => {
      setAvailability(event.target.value as DemoAvailability);
      setReplacementError("");
    }}>
      {DEMO_AVAILABILITIES.map(state => <option key={state} value={state}>{state[0].toUpperCase() + state.slice(1)}</option>)}
    </select>
    {availability === "replaced" && <>
      <label htmlFor={`${id}-url`}>Replacement URL (optional)</label>
      <input id={`${id}-url`} type="url" maxLength={2048} value={replacement}
        aria-invalid={Boolean(replacementError)} aria-describedby={replacementError ? `${id}-url-error` : undefined}
        onChange={event => { setReplacement(event.target.value); setReplacementError(""); }} />
      {replacementError && <p id={`${id}-url-error`} role="alert">{replacementError}</p>}
    </>}
    <button type="submit" disabled={busy}>Save demo availability</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
