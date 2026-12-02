/* eslint-disable @next/next/no-img-element -- Uploaded WebP images and local blob previews need no optimizer. */
"use client";
import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { articleSlug, categories, categoryLabel, confirmStaffConsent, emptyArticle, type ArticleInput } from "./policy";
import { Markdown } from "./Markdown";
import { StudentTags, StudentLookup } from "./StudentTags";
import { MediaUpload } from "./MediaUpload";
import styles from "./updates.module.css";
export type ArticleRecord = ArticleInput & { id: string; version: number; status: string; studentApprovedAt: string | null; studentNote: string; hasFeaturedPersonEmail?: boolean; consentRecordedAt?: Date | null };
function editorContent(record: ArticleRecord): ArticleInput {
  return Object.fromEntries(Object.keys(emptyArticle).map(key => [key, record[key as keyof ArticleInput] ?? emptyArticle[key as keyof ArticleInput]])) as ArticleInput;
}

export function ArticleEditor({ initial, canEdit = true }: { initial?: ArticleRecord; canEdit?: boolean }) {
  const router = useRouter();
  const [content, setContent] = useState<ArticleInput>(initial ? editorContent(initial) : emptyArticle);
  const [offline, setOffline] = useState(Boolean(initial?.featuredPersonName && !initial?.studentProfileId));
  const [record, setRecord] = useState(initial); const [manualSlug, setManualSlug] = useState(Boolean(initial));
  const searchParams = useSearchParams();
  const [staffEmailConsent, setStaffEmailConsent] = useState(() => canEdit && searchParams?.get("consent") !== "pending");
  const [message, setMessage] = useState(() => initial && searchParams?.get("saved") === initial.status ? `Saved: ${initial.status}` : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const hasSubjects = content.category === "student_success" || content.taggedStudents.length > 0;
  function field<K extends keyof ArticleInput>(key: K, value: ArticleInput[K]) { setContent(c => ({ ...c, [key]: value })); }
  async function save(action: string, label: string) {
    if (!canEdit || saving.current) return;
    setMessage("");
    setError("");
    if (action === "published" && hasSubjects && !staffEmailConsent) {
      setError(confirmStaffConsent);
      return;
    }
    saving.current = true;
    setBusy(true);
    const fallback = `${label} failed. Your edits are still here. Try again.`;
    try {
      const response = await fetch("/api/admin/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: record?.id, version: record?.version, action, content, staffEmailConsent }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.id) {
        const details = data?.error?.details?.map((d: { field: string; message: string }) => {
          const field = d.field.replace(/^content\./, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
          return field ? `${field} — ${d.message}` : d.message;
        }).join(" ");
        setError(details || data?.error?.message || fallback);
        return;
      }
      setRecord(data);
      setContent(editorContent(data));
      setMessage(`Saved: ${data.status}`);
      if (!record) router.replace(`/admin/updates/${data.id}?saved=${data.status}${hasSubjects && !staffEmailConsent ? "&consent=pending" : ""}`);
    } catch {
      setError(fallback);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return <><p>Status: {record?.status ?? "new draft"}</p>{record?.studentNote && <p>Student feedback: {record.studentNote}</p>}<div className={styles.editor}><fieldset className={styles.form} disabled={!canEdit || busy}><legend>Post details</legend>
    <label>Title<input value={content.title} maxLength={200} onChange={e => { field("title", e.target.value); if (!manualSlug) field("slug", articleSlug(e.target.value)); }} /></label>
    <label>Slug<input value={content.slug} onChange={e => { setManualSlug(true); field("slug", e.target.value); }} /></label>
    <label>Category<select value={content.category} onChange={e => setContent(c => ({ ...c, category: e.target.value as ArticleInput["category"], taggedStudents: [] }))}>{categories.map(c => <option key={c} value={c}>{categoryLabel[c]}</option>)}</select></label>
    <p>Student highlight &rarr; Stories House. News/Event &rarr; Newsstand (tag students to add it to their book too).</p>
    {content.category !== "student_success" && <StudentTags value={content.taggedStudents} onChange={tags => field("taggedStudents", tags)} />}
    <label>Excerpt (up to 200 characters)<input value={content.excerpt} maxLength={200} onChange={e => field("excerpt", e.target.value)} /></label>
    <label>Author display name<input value={content.authorDisplayName} maxLength={160} onChange={e => field("authorDisplayName", e.target.value)} /></label>
    {content.category === "student_success" && <>
      <label><input type="checkbox" checked={offline} onChange={e => {
        setOffline(e.target.checked);
        if (e.target.checked) field("studentProfileId", null);
        else setContent(previous => ({ ...previous, featuredPersonId: null, featuredPersonName: "", featuredPersonRole: "", featuredPersonMediaId: null, featuredPersonEmail: null, consentSource: "" }));
      }} /> Student not on the platform yet</label>
      {offline ? <>
        <StudentLookup onPerson={p => setContent(c => ({ ...c, featuredPersonId: p.id, featuredPersonName: p.name, featuredPersonRole: p.role, featuredPersonMediaId: p.mediaId, featuredPersonEmail: undefined }))} />
        <label>Student name<input value={content.featuredPersonName} maxLength={120} onChange={e => field("featuredPersonName", e.target.value)} /></label>
        <label>One-line role<input value={content.featuredPersonRole} maxLength={140} onChange={e => field("featuredPersonRole", e.target.value)} /></label>
        <MediaUpload kind="featured_person" onUpload={id => field("featuredPersonMediaId", id)} />
        {content.featuredPersonMediaId && <div className={styles.actions}><img className={styles.avatar} src={`/media/${content.featuredPersonMediaId}`} alt="Current story photo" /><button type="button" onClick={() => field("featuredPersonMediaId", null)}>Remove story photo</button></div>}
        <label>Private Algoma email<input type="email" autoComplete="off" value={content.featuredPersonEmail ?? ""} onChange={e => field("featuredPersonEmail", e.target.value.trim() || undefined)} /><small>{record?.hasFeaturedPersonEmail ? "A private address is saved. Leave blank to keep it." : "Optional. Used only to match a verified profile later."}</small></label>
        {record?.hasFeaturedPersonEmail && <button type="button" onClick={() => field("featuredPersonEmail", null)}>{content.featuredPersonEmail === null ? "Saved email will be removed" : "Remove saved email"}</button>}
      </> : <label>Student profile ID<input value={content.studentProfileId ?? ""} onChange={e => field("studentProfileId", e.target.value || null)} /><small>Use the ID at the end of the student&apos;s portfolio URL.</small></label>}
    </>}
    {content.category === "event" && <><label>Event name<input value={content.eventName} onChange={e => field("eventName", e.target.value)} /></label><label>Event date<input type="date" value={content.eventDate ?? ""} onChange={e => field("eventDate", e.target.value || null)} /></label><label>Event location<input value={content.eventLocation} onChange={e => field("eventLocation", e.target.value)} /></label></>}
    <MediaUpload kind="article_cover" onUpload={id => field("coverMediaId", id)} />{content.coverMediaId && <div className={styles.actions}><button type="button" onClick={() => field("coverMediaId", null)}>Remove cover</button></div>}
    <label>Cover alt text<input value={content.coverAlt} onChange={e => field("coverAlt", e.target.value)} /></label>
    <label>Body (Markdown)<textarea value={content.bodyMarkdown} onChange={e => field("bodyMarkdown", e.target.value)} /></label>
    <MediaUpload kind="article_inline" onUpload={id => setContent(c => ({ ...c, bodyMarkdown: `${c.bodyMarkdown}\n\n![Describe this image](/media/${id})\n` }))} />
    <label>Tags (comma separated)<input value={content.tags.join(", ")} onChange={e => field("tags", e.target.value.split(",").map(v => v.trim()))} onBlur={() => field("tags", content.tags.filter(Boolean))} /></label>
    {canEdit && hasSubjects && <div>
      <label className={styles.checkbox}>
        <input type="checkbox" checked={staffEmailConsent} aria-describedby="staff-email-consent-help" onChange={e => setStaffEmailConsent(e.target.checked)} />
        Consent handled by staff via email
      </label>
      <small id="staff-email-consent-help">Confirm only after the student or students featured in this post have agreed by email.</small>
    </div>}
    <div className={styles.actions}>{[["draft", "Save draft"], ["in_review", "Send to review"], ["published", "Publish"], ["draft", "Unpublish"], ["archived", "Archive"]].map(([action, label]) => <button key={label} type="button" disabled={busy} onClick={() => save(action, label)}>{label}</button>)}</div>
    <p role="status" aria-label="Post save status">{busy ? "Saving post…" : message}</p>
    {error && <p role="alert">{error}</p>}
  </fieldset><section className={styles.preview} aria-label="Live preview"><h2>Live preview</h2><h3>{content.title}</h3><p>{content.excerpt}</p>{content.coverMediaId && <img src={`/media/${content.coverMediaId}`} alt={content.coverAlt} style={{ maxWidth: "100%" }} />}<div className={styles.body}><Markdown body={content.bodyMarkdown} /></div></section></div></>;
}
