"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { adminList, setProjectShowcase } from "./service";
import styles from "@/components/project-editor/project-editor.module.css";
import admin from "./admin.module.css";

type ProjectRow = Awaited<ReturnType<typeof adminList>>["projects"][number];
type ShowcaseResult = Awaited<ReturnType<typeof setProjectShowcase>>;

export function AdminProjectList({ rows, initialStatus = "all", initialSort = "updated", canCurate = false }: {
  rows: ProjectRow[];
  initialStatus?: string;
  initialSort?: "updated" | "showcase";
  canCurate?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [sort, setSort] = useState<string>(initialSort);
  const [saved, setSaved] = useState<Record<string, ShowcaseResult>>({});
  const filtered = rows.map(row => ({ ...row, ...saved[row.id] }))
    .filter(row => (status === "all" || status === row.lifecycle)
      && [row.title, row.domain, row.repository].join(" ").toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "showcase") return Number(b.featured) - Number(a.featured) || a.displayOrder - b.displayOrder || a.title.localeCompare(b.title);
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  return <section className={styles.section}>
    {rows.length > 0 && <div className={admin.filters}>
      <div><label htmlFor="project-search">Search projects</label><input id="project-search" type="search" value={query} onChange={event => setQuery(event.target.value)} /></div>
      <div><label htmlFor="project-status">Publication status</label><select id="project-status" value={status} onChange={event => setStatus(event.target.value)}>{["all", "draft", "published", "unpublished", "archived"].map(value => <option key={value} value={value}>{value}</option>)}</select></div>
      <div><label htmlFor="project-sort">Sort projects</label><select id="project-sort" value={sort} onChange={event => setSort(event.target.value)}><option value="updated">Recently updated</option><option value="title">Title</option><option value="showcase">Showcase order</option></select></div>
    </div>}
    <p role="status">{filtered.length} projects found</p>
    {filtered.map(project => <article key={project.id} className={admin.projectRow} aria-label={project.title}>
      <p className={`ui-eyebrow ${styles.eyebrow}`}><span className={admin.status} data-status={project.lifecycle}>{project.lifecycle}</span>{project.domain}</p>
      <h2>{project.managementMode === "ADMIN_MANAGED" ? <Link href={`/admin/projects/${project.id}`}>{project.title}</Link> : project.title}</h2>
      <small>Updated {new Date(project.updatedAt).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Toronto" })} / Revision {project.version}</small>
      {canCurate ? <ShowcaseControls project={project} onSaved={result => setSaved(current => ({ ...current, [project.id]: result }))} /> : <p>{project.featured ? `Featured / order ${project.displayOrder}` : "Unfeatured"}</p>}
      {canCurate && project.managementMode !== "ADMIN_MANAGED" && <p><Link href={`/admin/demo-availability/${encodeURIComponent(project.id)}`}>Change demo availability</Link></p>}
      {project.managementMode === "ADMIN_MANAGED" ? <div className={styles.actions}>
        <Link href={`/admin/projects/${project.id}/edit`}>Open editor</Link>
        <Link href={`/admin/projects/${project.id}/preview`}>Preview</Link>
        <Link href={`/admin/projects/${project.id}/demo`}>Configure experience</Link>
      </div> : project.lifecycle === "published" && <Link href={`/projects/${encodeURIComponent(project.id)}`}>View public project</Link>}
    </article>)}
    {!filtered.length && <p>{rows.length ? "No projects match these filters. Try another search or publication status." : "No projects yet."}</p>}
  </section>;
}

function ShowcaseControls({ project, onSaved }: { project: ProjectRow; onSaved: (result: ShowcaseResult) => void }) {
  const [featured, setFeatured] = useState(project.featured);
  const [order, setOrder] = useState(String(project.displayOrder));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/projects/${encodeURIComponent(project.id)}/showcase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          featured, displayOrder: Number(order), version: project.version,
          previous: { featured: project.featured, displayOrder: project.displayOrder },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not save showcase settings.");
      onSaved(result);
      setNotice("Showcase settings saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save showcase settings.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={save}>
    <fieldset className={admin.curation} disabled={busy}>
      <legend>Showcase settings</legend>
      <label className={styles.choice}><input type="checkbox" checked={featured} onChange={event => setFeatured(event.target.checked)} />Featured</label>
      <label>Display order <input type="number" min={0} max={100000} required value={order} onChange={event => setOrder(event.target.value)} /></label>
      <button type="submit" disabled={featured === project.featured && Number(order) === project.displayOrder}>Save showcase settings</button>
    </fieldset>
    {notice && <p role="status" aria-label="Showcase feedback">{notice}</p>}
  </form>;
}
