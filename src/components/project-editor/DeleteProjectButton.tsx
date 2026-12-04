"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import styles from "./project-editor.module.css";

export function DeleteProjectButton({ projectId, title, disabled = false }: {
  projectId: string;
  title: string;
  disabled?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [shared, setShared] = useState(false);
  const projectPath = encodeURIComponent(projectId);

  function open() {
    setTyped("");
    setError("");
    setShared(false);
    dialog.current?.showModal();
    confirmation.current?.focus();
  }

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || shared || typed !== title) return;

    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/student/projects/${projectPath}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: typed }),
      });
      if (!response.ok) {
        const result = await response.json();
        setShared(result.error?.code === "ACCEPTED_CONTRIBUTORS");
        throw new Error(result.error?.message || "Could not delete the project.");
      }
      if (window.location.pathname === "/student/projects") window.location.reload();
      else window.location.replace("/student/projects#project-workspace");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not delete the project.");
      setPending(false);
      // The submit button may have lost focus while disabled.
      confirmation.current?.focus();
    }
  }

  return <>
    <button ref={trigger} type="button" className={styles.danger} aria-haspopup="dialog" disabled={disabled} onClick={open}>Delete project</button>
    <dialog
      ref={dialog}
      className={styles.deleteDialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onClose={() => trigger.current?.focus()}
      onCancel={event => { if (pending) event.preventDefault(); }}
    >
      <form onSubmit={remove}>
        <h2 id={`${id}-title`}>Delete project?</h2>
        <p id={`${id}-description`}>This removes <strong>{title}</strong> from your workspace and public view. Staff can restore it within 30 days.</p>
        <label htmlFor={`${id}-confirmation`}>Type the project name to confirm</label>
        <input
          id={`${id}-confirmation`}
          ref={confirmation}
          value={typed}
          onChange={event => setTyped(event.target.value)}
          readOnly={pending}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        {error && <p role="alert">{error}</p>}
        {shared && <p><Link href={`/student/projects/${projectPath}/team#project-team`} onClick={() => dialog.current?.close()}>Transfer maintenance in Contribution &amp; team</Link></p>}
        <div className={styles.actions}>
          <button type="button" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className={styles.danger} disabled={pending || shared || typed !== title}>{pending ? "Deleting…" : "Delete project"}</button>
        </div>
      </form>
    </dialog>
  </>;
}
