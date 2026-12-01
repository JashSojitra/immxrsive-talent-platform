"use client";
import { useState } from "react";
import type { adminSkills } from "./skills";
import styles from "@/components/project-editor/project-editor.module.css";
export function AdminSkills({ initial, editable }: { initial: Awaited<ReturnType<typeof adminSkills>>; editable: boolean }) {
  const [rows, setRows] = useState(initial); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function act(body: unknown) {
    setBusy(true); setMessage("");
    try { const response = await fetch("/api/admin/skills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await response.json(); if (!response.ok) throw new Error(data.error?.message ?? "Unable to update skill."); setRows(data); setMessage("Skill updated. Action recorded in the audit ledger."); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  return <><p>Custom skills and their usage across profiles and projects.</p><p role="status">{message}</p>{rows.filter(s => !s.isStandard).map(skill => <form key={skill.id} className={styles.card} onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value"); void act({ id: skill.id, action, ...(action === "rename" ? { name: data.get("name") } : action === "merge" ? { targetId: data.get("targetId") } : {}) }); }}><fieldset disabled={busy || !editable}><legend>{skill.name} &middot; {skill.usageCount} uses</legend><label>Skill name<input name="name" defaultValue={skill.name} maxLength={40} required /></label><button name="action" value="rename">Rename</button><button name="action" value="promote">Promote to standard</button><label>Merge into<select name="targetId" defaultValue=""><option value="" disabled>Choose existing skill</option>{rows.filter(s => s.id !== skill.id).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label><button name="action" value="merge">Merge</button></fieldset></form>)}{!rows.some(s => !s.isStandard) && <p>No custom skills yet.</p>}</>;
}
