/* eslint-disable @next/next/no-img-element -- Uploaded WebP images and local blob previews need no optimizer. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { approvalInvalidated, articleInput, articleSlug, categories, categoryLabel, emptyArticle, type ArticleInput, type StoryProfile } from "./policy";
import { Markdown } from "./Markdown";
import { MediaUpload } from "./MediaUpload";
import { StoryProfilePicker } from "./StoryProfilePicker";
import { withoutPublicContacts } from "@/lib/public-contact";
import styles from "./updates.module.css";
export type ArticleRecord = ArticleInput & { id: string; version: number; status: string; studentApprovedAt: string | null; studentNote: string; hasFeaturedPersonEmail?: boolean; consentRecordedAt?: string | null };
function editorContent(record: ArticleRecord): ArticleInput {
  return Object.fromEntries(Object.keys(emptyArticle).map(key => [key, record[key as keyof ArticleInput]])) as ArticleInput;
}

export function ArticleEditor({ initial, initialProfile, canEdit = true }: {
  initial?: ArticleRecord;
  initialProfile?: StoryProfile;
  canEdit?: boolean;
}) {
  const router = useRouter();
  const [content, setContent] = useState<ArticleInput>(initial ? editorContent(initial) : emptyArticle);
  const [offline, setOffline] = useState(Boolean(initial?.featuredPersonName && !initial?.studentProfileId));
  const [record, setRecord] = useState(initial); const [manualSlug, setManualSlug] = useState(Boolean(initial));
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [selectedProfile, setSelectedProfile] = useState(initialProfile);
  function field<K extends keyof ArticleInput>(key: K, value: ArticleInput[K]) { setContent(c => ({ ...c, [key]: value })); }
  async function save(action: string) {
    if (busy || uploading) return;
    setSaveError("");
    if (action === "published" && content.category === "student_success" && content.studentProfileId) {
      const parsed = articleInput.safeParse(content);
      const hasApproval = record && (record.studentApprovedAt || record.consentRecordedAt)
        && parsed.success && !approvalInvalidated(record, withoutPublicContacts(parsed.data));
      if (!hasApproval && !window.confirm("Publish without student approval?")) return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: record?.id, version: record?.version, action, content }),
      });
      if (!response.ok) {
        const data: { error?: { details?: { message: string }[]; message?: string } } | null =
          await response.json().catch(() => null);
        throw new Error(data?.error?.details?.map(issue => issue.message).join(" ") || data?.error?.message || "The post could not be saved. Try again.");
      }
      const saved: ArticleRecord = await response.json();
      setRecord(saved);
      setContent(editorContent(saved));
      setManualSlug(true);
      setMessage(`Saved: ${saved.status}${saved.studentApprovedAt ? " · Student approved" : ""}`);
      if (!record) router.replace(`/admin/updates/${saved.id}`);
      else router.refresh();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "The post could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <><p role="status">{busy ? "Saving…" : message || `Status: ${record?.status ?? "new draft"}`}</p>{record?.studentNote && <p>Student feedback: {record.studentNote}</p>}<div className={styles.editor}><fieldset className={styles.form} disabled={!canEdit || busy || uploading}><legend>Post details</legend>
    <label>Title<input value={content.title} maxLength={200} onChange={e => { field("title", e.target.value); if (!manualSlug) field("slug", articleSlug(e.target.value)); }} /></label>
    <label>Slug<input value={content.slug} onChange={e => { setManualSlug(true); field("slug", e.target.value); }} /></label>
    <label>Category<select value={content.category} onChange={e => field("category", e.target.value as ArticleInput["category"])}>{categories.map(c => <option key={c} value={c}>{categoryLabel[c]}</option>)}</select></label>
    <label>Excerpt (up to 200 characters)<input value={content.excerpt} maxLength={200} onChange={e => field("excerpt", e.target.value)} /></label>
    <label>Author display name<input value={content.authorDisplayName} maxLength={160} onChange={e => field("authorDisplayName", e.target.value)} /></label>
    {content.category === "student_success" && <>
      <label><input type="checkbox" checked={offline} onChange={e => {
        setOffline(e.target.checked);
        if (e.target.checked) {
          setSelectedProfile(undefined);
          field("studentProfileId", null);
        }
        else setContent(previous => ({ ...previous, featuredPersonName: "", featuredPersonRole: "", featuredPersonMediaId: null, featuredPersonEmail: null, consentSource: "" }));
      }} /> Student not on the platform yet</label>
      {offline ? <>
        <label>Student name<input value={content.featuredPersonName} maxLength={120} onChange={e => field("featuredPersonName", e.target.value)} /></label>
        <label>One-line role<input value={content.featuredPersonRole} maxLength={140} onChange={e => field("featuredPersonRole", e.target.value)} /></label>
        <MediaUpload kind="featured_person" onUploading={setUploading} onUpload={id => field("featuredPersonMediaId", id)} />
        {content.featuredPersonMediaId && <div className={styles.actions}><img className={styles.avatar} src={`/media/${content.featuredPersonMediaId}`} alt="Current story photo" /><button type="button" onClick={() => field("featuredPersonMediaId", null)}>Remove story photo</button></div>}
        <label>Private Algoma email<input type="email" autoComplete="off" value={content.featuredPersonEmail ?? ""} onChange={e => field("featuredPersonEmail", e.target.value.trim() || undefined)} /><small>{record?.hasFeaturedPersonEmail ? "A private address is saved. Leave blank to keep it." : "Optional. Used only to match a verified profile later."}</small></label>
        {record?.hasFeaturedPersonEmail && <button type="button" onClick={() => field("featuredPersonEmail", null)}>{content.featuredPersonEmail === null ? "Saved email will be removed" : "Remove saved email"}</button>}
        <label>Consent source<input value={content.consentSource} maxLength={300} placeholder="Email, Nov 10 2026" onChange={e => field("consentSource", e.target.value)} /><small>Save only after the student has agreed to this story and photo.</small></label>
        {record?.consentRecordedAt && <p>Offline consent was recorded.</p>}
      </> : <StoryProfilePicker selected={selectedProfile} onSelect={profile => {
        setSelectedProfile(profile);
        field("studentProfileId", profile?.id ?? null);
      }} />}
    </>}
    {content.category === "event" && <><label>Event name<input value={content.eventName} onChange={e => field("eventName", e.target.value)} /></label><label>Event date<input type="date" value={content.eventDate ?? ""} onChange={e => field("eventDate", e.target.value || null)} /></label><label>Event location<input value={content.eventLocation} onChange={e => field("eventLocation", e.target.value)} /></label></>}
    <MediaUpload kind="article_cover" onUploading={setUploading} onUpload={id => field("coverMediaId", id)} />{content.coverMediaId && <div className={styles.actions}><button type="button" onClick={() => field("coverMediaId", null)}>Remove cover</button></div>}
    <label>Cover alt text<input value={content.coverAlt} onChange={e => field("coverAlt", e.target.value)} /></label>
    <label>Body (Markdown)<textarea value={content.bodyMarkdown} onChange={e => field("bodyMarkdown", e.target.value)} /></label>
    <MediaUpload kind="article_inline" onUploading={setUploading} onUpload={id => setContent(previous => ({ ...previous, bodyMarkdown: `${previous.bodyMarkdown}\n\n![Describe this image](/media/${id})\n` }))} />
    <label>Tags (comma separated)<input value={content.tags.join(", ")} onChange={e => field("tags", e.target.value.split(",").map(v => v.trim()))} onBlur={() => field("tags", content.tags.filter(Boolean))} /></label>
    <div className={styles.actions}>{[["draft", "Save draft"], ["in_review", "Send to review"], ...(content.category === "student_success" && !offline ? [["request_approval", "Request student approval"]] : []), ["published", "Publish"], ["draft", "Unpublish"], ["archived", "Archive"]].map(([action,label]) => <button key={label} type="button" onClick={() => save(action)}>{label}</button>)}</div>
    <p role="alert">{saveError}</p>
  </fieldset><section className={styles.preview} aria-label="Live preview"><h2>Live preview</h2><h3>{content.title}</h3><p>{content.excerpt}</p>{content.coverMediaId && <img src={`/media/${content.coverMediaId}`} alt={content.coverAlt} style={{ maxWidth: "100%" }} />}<div className={styles.body}><Markdown body={content.bodyMarkdown} /></div></section></div></>;
}
