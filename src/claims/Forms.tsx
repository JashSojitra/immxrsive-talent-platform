"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "@/components/project-editor/project-editor.module.css";

type FormKind = { kind: "student"; studentId: string }
  | { kind: "decision"; claimId: string; canApprove: boolean }
  | { kind: "reassign"; studentId: string; expectedOwnerUserId: string };

export function ClaimForm(props: FormKind) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action = submitter instanceof HTMLButtonElement ? submitter.value : "";
    if (props.kind === "decision" && action !== "approve" && action !== "reject") return;
    const fields = new FormData(form);
    const reason = String(fields.get("reason") ?? "");
    const body = props.kind === "student" ? { studentId: props.studentId }
      : props.kind === "decision" ? { action, claimId: props.claimId, reason }
      : { action: "reassign", studentId: props.studentId, expectedOwnerUserId: props.expectedOwnerUserId,
          targetUserId: String(fields.get("targetUserId") ?? ""), reason };
    setBusy(true);
    setFeedback("");
    setFailed(false);
    try {
      const response = await fetch(props.kind === "student" ? "/api/v1/student/profile/claims" : "/api/admin/profile-claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: { status?: string; error?: { message?: string } } = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The profile claim could not be saved.");
      setFeedback(result.status === "pending" ? "Claim submitted. Needs staff review." : "Saved.");
      form.reset();
      router.refresh();
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "The profile claim could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return <form className={styles.editor} onSubmit={submit}>
    {props.kind !== "student" && <div className={styles.section}>
      {props.kind === "reassign" && <label>New owner’s account reference<input name="targetUserId" required maxLength={256} /></label>}
      <label>Reason<textarea name="reason" required maxLength={2000} /></label>
    </div>}
    <div className={styles.actions}>
      {props.kind === "student" && <button className="ui-button ui-button-primary" disabled={busy} type="submit">Claim this profile</button>}
      {props.kind === "decision" && props.canApprove && <button className="ui-button ui-button-primary" disabled={busy} type="submit" value="approve">Approve</button>}
      {props.kind === "decision" && <button className="ui-button" disabled={busy} type="submit" value="reject">Reject</button>}
      {props.kind === "reassign" && <button className="ui-button ui-button-primary" disabled={busy} type="submit">Reassign ownership</button>}
    </div>
    {feedback && <p role={failed ? "alert" : "status"}>{feedback}</p>}
  </form>;
}
