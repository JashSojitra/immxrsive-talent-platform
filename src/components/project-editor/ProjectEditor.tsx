"use client";
import { SkillPicker } from "@/components/skills/SkillPicker";
import Link from "next/link";
import { DeleteProjectButton } from "./DeleteProjectButton";
import { ScreenshotsEditor } from "./ScreenshotsEditor";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ProjectEditorData, ProjectRoleOption } from "@/projects/types";
import type { ProjectDraft } from "@/projects/validation";
import { GitHubImportPanel, type GitHubSuggestions } from "./GitHubImportPanel";
import { DuplicateWarning } from "./DuplicateWarning";
import { EmbedTester } from "./EmbedTester";
import type { DuplicateResult } from "@/projects/duplicates";
import styles from "./project-editor.module.css";

type FormDraft = Omit<ProjectDraft, "technologies"> & { technologyText: string };
const emptyDraft: ProjectDraft = { title: "", description: "", domain: "", projectDate: null, projectStatus: "in_progress", technologies: [], repositories: [], links: [], media: [], displayMode: "embed" };
// The playable demo has its own field; this list holds everything else.
const mediaKinds = { video: "Video walkthrough URL", source: "Other source link", fallback_image: "Backup image URL", fallback_video: "Backup video URL", fallback_link: "Backup link (write-up, slides)" };
const displayModes = { embed: "Embedded — play it inside ImmXrsive", external: "External — open it in a new tab", video: "Video — show my video walkthrough first", static: "Static — screenshots and description only" };
const displayModeHelp = {
  embed: "Visitors press Play to load your site inside the project page. Use Test embed to check it works. A new-tab button is always shown too.",
  external: "Visitors get a button that opens your site in a new tab. Best when your site refuses to be embedded or needs a full browser window.",
  video: "Your video walkthrough is shown first. Add it under More evidence. Your live demo link stays available as a button.",
  static: "No player is shown. Visitors see your screenshots, description and links. Good while your demo isn't deployed yet.",
};
const toForm = ({ technologies, ...draft }: ProjectDraft): FormDraft => ({ ...draft, technologyText: technologies.join(", ") });
const toDraft = ({ technologyText, ...draft }: FormDraft): ProjectDraft => ({ ...draft, technologies: technologyText.split(/[,\n]/).map(t => t.trim()).filter(Boolean) });
type Feedback = { code: string; message: string; details?: Array<{ field: string; message: string }> };

export function ProjectEditor({ initialData, roles, vocabulary }: { initialData: ProjectEditorData | null; roles: ProjectRoleOption[]; vocabulary?: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialData);
  const [draft, setDraft] = useState(() => toForm(initialData?.draft ?? emptyDraft));
  const [creatorRoleId, setCreatorRoleId] = useState(roles[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateResult | null>(null);
  const duplicateRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (duplicates) duplicateRef.current?.focus(); }, [duplicates]);
  const [success, setSuccess] = useState("");
  const feedbackRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const dirty = !saved || JSON.stringify(draft) !== JSON.stringify(toForm(saved.draft));
  useEffect(() => { if (feedback) feedbackRef.current?.focus(); }, [feedback]);
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  const set = <K extends keyof FormDraft>(key: K, value: FormDraft[K]) => { setDuplicates(null); setDraft(current => ({ ...current, [key]: value })); };
  const liveIndex = draft.media.findIndex(m => m.kind === "playable"); const live = liveIndex >= 0 ? draft.media[liveIndex] : undefined;
  const evidence = draft.media.map((row, index) => ({ row, index })).filter(({ row }) => row.kind !== "playable");
  const liveLooksLikeRepository = /^https?:\/\/(www\.)?github\.com\//i.test(live?.url ?? "");
  function setLiveUrl(url: string) {
    if (!url) set("media", draft.media.filter((_, i) => i !== liveIndex));
    else if (live) set("media", draft.media.map((r, i) => i === liveIndex ? { ...r, url } : r));
    else set("media", [...draft.media, { kind: "playable", label: "Live demo", url, altText: "" }]);
  }

  async function request(action: "save" | "publication" | "reload", acknowledgement?: string) {
    if (busy.current) return;
    if (action === "reload" && dirty && !window.confirm("Replace your unsaved edits with the latest saved project?")) return;
    if (action === "publication" && (!saved || dirty || !window.confirm(saved.project.publicationStatus === "published" ? "Unpublish this project? Its saved information will remain private." : "Publish this project so visitors can view it?"))) return;
    busy.current = true; setPending(true); setFeedback(null); setSuccess("");
    const id = saved?.project.id;
    const path = `/api/v1/student/projects${id ? `/${id}` : ""}${action === "publication" ? "/publication" : ""}`;
    const payload = action === "publication" ? { version: saved!.project.version, published: saved!.project.publicationStatus !== "published" }
      : saved ? { version: saved.project.version, draft: toDraft(draft) } : { draft: toDraft(draft), creatorRoleId, ...(acknowledgement ? { duplicateAcknowledgement: acknowledgement } : {}) };
    try {
      if (!id && action === "save" && !acknowledgement) {
        const check = await fetch("/api/v1/student/project-duplicates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: toDraft(draft) }) });
        const result = await check.json();
        if (!check.ok) { setFeedback(result.error ?? { code: "CHECK_FAILED", message: "Existing projects could not be checked. Your input is kept; try again." }); return; }
        if (result.hasExactMatch || result.matches.length) { setDuplicates(result); return; }
      }
      const response = await fetch(path, action === "reload" ? { cache: "no-store" } : { method: action === "publication" || !id ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json() as ProjectEditorData & { error?: Feedback; duplicates?: DuplicateResult };
      if (!response.ok) { if (body.duplicates) setDuplicates(body.duplicates); setFeedback(body.error ?? { code: "SAVE_FAILED", message: "The project could not be saved. Your edits have been kept." }); return; }
      setSaved(body); setDraft(toForm(body.draft));
      if (action === "reload") requestAnimationFrame(() => document.getElementById("project-title")?.focus());
      setSuccess(action === "publication" ? body.project.publicationStatus === "published" ? "Project published." : "Project unpublished. Your saved information is preserved." : action === "reload" ? "Latest saved project loaded." : "Project saved.");
      if (!id) router.replace(`/student/projects/${body.project.id}/edit`);
      router.refresh();
    } catch { setFeedback({ code: "SAVE_FAILED", message: "The project could not be saved. Your edits have been kept. Try again." }); }
    finally { busy.current = false; setPending(false); }
  }
  function save(event: FormEvent) { event.preventDefault(); void request("save"); }
  const focusNew = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
  const validationProps = (field: string, hint?: string) => {
    const invalid = feedback?.details?.some(detail => [`draft.${field}`, field].some(path => detail.field === path || detail.field.startsWith(`${path}.`))) ?? false;
    return { "aria-invalid": invalid, "aria-describedby": [hint, invalid && "project-errors"].filter(Boolean).join(" ") || undefined, "aria-errormessage": invalid ? "project-errors" : undefined };
  };
  function applySuggestions(s: GitHubSuggestions) {
    if ((draft.title || draft.description || draft.technologyText || draft.repositories.length) && !window.confirm("Apply reviewed title and description, and add repository/technology suggestions to your current draft? Existing repositories are kept.")) return false;
    setDuplicates(null); setDraft(current => ({ ...current, title: s.title, description: s.description,
      technologyText: [...new Set([...toDraft(current).technologies, ...s.technologies])].join(", "),
      repositories: current.repositories.some(r => r.url.toLowerCase() === s.repositoryUrl.toLowerCase()) ? current.repositories : [...current.repositories, { url: s.repositoryUrl }] }));
    setSuccess("Suggestions applied to your editable draft. Nothing has been saved."); return true;
  }
  return <>
    {saved && <p><Link href={`/student/projects/${saved.project.id}/requests`}>Request official verification or company association</Link></p>}
    {!saved ? <GitHubImportPanel vocabulary={vocabulary} onApply={applySuggestions} disabled={pending} /> : null}
    {duplicates ? <div ref={duplicateRef} tabIndex={-1}><DuplicateWarning result={duplicates} disabled={pending} onContinue={() => void request("save", duplicates.acknowledgement)} /></div> : null}
    {saved ? <aside className={styles.identity} aria-label="Saved project"><span>{saved.project.publicationStatus === "published" ? "Published project" : "Private draft"}</span><code>{saved.project.id}</code><p>{dirty ? "You have unsaved changes." : "Your saved project is up to date."}</p></aside> : null}
    {feedback ? <div id="project-errors" className={styles.feedback} role="alert" aria-labelledby="project-errors-title" tabIndex={-1} ref={feedbackRef}><h2 id="project-errors-title">{feedback.code === "EDIT_CONFLICT" ? "This project changed in another session." : "Project not saved"}</h2><p>{feedback.message}</p>{feedback.details?.length ? <ul>{feedback.details.map((detail, index) => <li key={index}>{detail.message}</li>)}</ul> : null}<p>Your entered information has been kept.</p>{feedback.code === "EDIT_CONFLICT" ? <button type="button" disabled={pending} onClick={() => void request("reload")}>Load latest saved project</button> : null}</div> : null}
    {success ? <p className={styles.success} role="status" aria-label="Project feedback">{success}</p> : null}
    <form onSubmit={save} aria-label="Project editor" className={styles.editor}>
      <fieldset disabled={pending} className={styles.section}><legend><span>01 / The idea</span>Make the work legible.</legend>
        <label htmlFor="project-title">Project title</label><input {...validationProps("title")} id="project-title" required maxLength={160} value={draft.title} onChange={e => set("title", e.target.value)} />
        <label htmlFor="project-description">Short description</label><textarea {...validationProps("description", "description-help")} id="project-description" maxLength={2000} rows={4} value={draft.description} onChange={e => set("description", e.target.value)} /><small id="description-help">Summarize the project. Add a description before publishing.</small>
        <div className={styles.columns}><div><label htmlFor="project-domain">Domain / type</label><input {...validationProps("domain")} id="project-domain" required maxLength={120} value={draft.domain} onChange={e => set("domain", e.target.value)} /></div><div><label htmlFor="project-status">Project status</label><select {...validationProps("projectStatus")} id="project-status" value={draft.projectStatus} onChange={e => set("projectStatus", e.target.value as FormDraft["projectStatus"])}><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="on_hold">On hold</option></select></div><div><label htmlFor="project-date">Project date (optional)</label><input {...validationProps("projectDate")} id="project-date" type="date" value={draft.projectDate ?? ""} onChange={e => set("projectDate", e.target.value || null)} /></div></div>
        {!saved ? <><label htmlFor="creator-role">Your contributor role</label><select {...validationProps("creatorRoleId")} id="creator-role" required value={creatorRoleId} onChange={e => setCreatorRoleId(e.target.value)}>{roles.map(role => <option value={role.id} key={role.id}>{role.name}</option>)}</select><small>You become the initial maintainer and an accepted contributor.</small></> : null}
      </fieldset>
      <fieldset disabled={pending} className={styles.section}><legend><span>02 / Technology system</span>Built with intention.</legend><SkillPicker {...validationProps("technologies")} options={vocabulary} label="Project technologies" value={toDraft(draft).technologies} onChange={v => set("technologyText", v.join(", "))} /><small>These describe the project and do not become anyone&apos;s personal skills.</small></fieldset>
      <fieldset disabled={pending} className={styles.section}><legend><span>03 / Source code</span>Repositories, connected.</legend><p>Your <strong>GitHub repository URL</strong> is where your code lives, for people who want to read it. ImmXrsive never downloads or runs it — to let visitors try your project, add a live demo below. A project can have no repositories, or several. <Link href="/help/projects#repository">Help with repositories</Link></p>
        {draft.repositories.map((row, index) => <div className={styles.row} key={index}><label htmlFor={`repository-${index}`}>Repository {index + 1} URL</label><input {...validationProps(`repositories.${index}.url`)} id={`repository-${index}`} type="url" required maxLength={2048} placeholder="https://github.com/your-name/your-project" value={row.url} onChange={e => set("repositories", draft.repositories.map((r, i) => i === index ? { url: e.target.value } : r))} /><button type="button" aria-label={`Remove repository ${index + 1}`} onClick={() => set("repositories", draft.repositories.filter((_, i) => i !== index))}>Remove</button></div>)}
        <button type="button" disabled={draft.repositories.length >= 20} onClick={() => { set("repositories", [...draft.repositories, { url: "" }]); focusNew(`repository-${draft.repositories.length}`); }}>Add repository</button>
      </fieldset>
      <fieldset disabled={pending} className={styles.section}><legend><span>04 / Around the project</span>More ways to explore.</legend>
        {draft.links.map((row, index) => <div className={styles.row} key={index}><label htmlFor={`link-label-${index}`}>Public link {index + 1} label</label><input {...validationProps(`links.${index}.label`)} id={`link-label-${index}`} required maxLength={120} value={row.label} onChange={e => set("links", draft.links.map((r, i) => i === index ? { ...r, label: e.target.value } : r))} /><label htmlFor={`link-url-${index}`}>Public link {index + 1} URL</label><input {...validationProps(`links.${index}.url`)} id={`link-url-${index}`} required type="url" maxLength={2048} value={row.url} onChange={e => set("links", draft.links.map((r, i) => i === index ? { ...r, url: e.target.value } : r))} /><button type="button" aria-label={`Remove public link ${index + 1}`} onClick={() => set("links", draft.links.filter((_, i) => i !== index))}>Remove</button></div>)}
        <button type="button" disabled={draft.links.length >= 20} onClick={() => { set("links", [...draft.links, { label: "", url: "" }]); focusNew(`link-label-${draft.links.length}`); }}>Add public link</button>
      </fieldset>
      <fieldset disabled={pending} className={styles.section} id="live-demo"><legend><span>05 / Live demo</span>Let visitors try it.</legend>
        <p>Your <strong>live demo URL</strong> is the address of your running website — not your GitHub link. <Link href="/help/projects#deploy">How do I get one?</Link></p>
        <label htmlFor="project-live-demo">Live demo URL (optional)</label><input {...validationProps(`media.${liveIndex}.url`, "live-demo-help")} id="project-live-demo" type="text" inputMode="url" maxLength={2048} placeholder="https://your-project.vercel.app" value={live?.url ?? ""} onChange={e => setLiveUrl(e.target.value)} />
        <small id="live-demo-help">Must start with https://. Works with Vercel, GitHub Pages, Netlify, itch.io and most other hosts.</small>
        {liveLooksLikeRepository ? <p role="note">This looks like a GitHub repository page. Put it under <em>Source code</em> above, then deploy the project and paste the website address here. <Link href="/help/projects#deploy">See how</Link>.</p> : null}
        <label htmlFor="project-display-mode">How visitors see your demo</label><select {...validationProps("displayMode", "display-mode-help")} id="project-display-mode" value={draft.displayMode ?? "embed"} onChange={e => set("displayMode", e.target.value as FormDraft["displayMode"])}>{Object.entries(displayModes).map(([mode, label]) => <option value={mode} key={mode}>{label}</option>)}</select>
        <small id="display-mode-help">{displayModeHelp[draft.displayMode ?? "embed"]}</small>
        {live?.url ? <EmbedTester url={live.url} projectId={saved?.project.id} disabled={pending} /> : null}
        {saved?.demoTrusted && live?.url ? <p>Staff have turned on the full player for this link. Changing the link switches it back to the standard player.</p> : null}
      </fieldset>
      <fieldset disabled={pending} className={styles.section}><legend><span>06 / More evidence</span>Other ways in.</legend><p>Optional public HTTPS links: a video walkthrough, extra source links, or backup material for visitors who can&apos;t run the demo. Host videos on YouTube (360° works too) and paste the link: it plays right on your project page. <Link href="/help/projects#no-embed">When should I add these?</Link></p>
        {evidence.map(({ row, index }, position) => <div className={styles.row} key={index}><label htmlFor={`media-kind-${position}`}>Media {position + 1} type</label><select {...validationProps(`media.${index}.kind`)} id={`media-kind-${position}`} value={row.kind} onChange={e => set("media", draft.media.map((r, i) => i === index ? { ...r, kind: e.target.value as typeof row.kind } : r))}>{Object.entries(mediaKinds).map(([kind, label]) => <option value={kind} key={kind}>{label}</option>)}</select><label htmlFor={`media-label-${position}`}>Media {position + 1} label</label><input {...validationProps(`media.${index}.label`)} id={`media-label-${position}`} required maxLength={120} value={row.label} onChange={e => set("media", draft.media.map((r, i) => i === index ? { ...r, label: e.target.value } : r))} /><label htmlFor={`media-url-${position}`}>Media {position + 1} URL</label><input {...validationProps(`media.${index}.url`)} id={`media-url-${position}`} type="text" inputMode="url" required maxLength={2048} value={row.url} onChange={e => set("media", draft.media.map((r, i) => i === index ? { ...r, url: e.target.value } : r))} /><label htmlFor={`media-alt-${position}`}>Media {position + 1} description (optional)</label><input {...validationProps(`media.${index}.altText`)} id={`media-alt-${position}`} maxLength={500} value={row.altText} onChange={e => set("media", draft.media.map((r, i) => i === index ? { ...r, altText: e.target.value } : r))} /><button type="button" aria-label={`Remove media ${position + 1}`} onClick={() => set("media", draft.media.filter((_, i) => i !== index))}>Remove</button></div>)}
        <button type="button" disabled={draft.media.length >= 20} onClick={() => { set("media", [...draft.media, { kind: "fallback_link", label: "", url: "", altText: "" }]); focusNew(`media-kind-${evidence.length}`); }}>Add media link</button>
      </fieldset>
      <div className={styles.actions}><button className={styles.primary} disabled={pending || Boolean(saved && !dirty)} type="submit">{pending ? "Saving…" : saved ? "Save project" : "Create project"}</button><span>{saved ? "Only you, as maintainer, can edit shared fields." : "Your project starts as a private draft."}</span></div>
    </form>
    <ScreenshotsEditor projectId={saved?.project.id} disabled={pending} />
    {saved ? <section className={styles.publication} aria-labelledby="publication-title"><p className={`ui-eyebrow ${styles.eyebrow}`}>07 / Share the evidence</p><h2 id="publication-title">Ready for an audience?</h2><p>Preview the saved project, then choose when it becomes public. Your profile&apos;s publication and contributor visibility remain separate. <Link href="/help/projects#publish">Publishing checklist</Link></p><div className={styles.actions}><Link href={`/student/projects/${saved.project.id}/preview`}>Preview saved project</Link><button type="button" disabled={pending || dirty} onClick={() => void request("publication")}>{saved.project.publicationStatus === "published" ? "Unpublish project" : "Publish project"}</button>{saved.project.publicationStatus === "published" ? <Link href={`/projects/${saved.project.id}`}>View public project</Link> : null}</div>{dirty ? <p>Save your changes before publishing or unpublishing.</p> : null}</section> : null}
    {saved && <DeleteProjectButton projectId={saved.project.id} title={saved.draft.title} disabled={pending} />}
  </>;
}
