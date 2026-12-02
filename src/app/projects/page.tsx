import { launch } from "@/config/launch";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { getRuntimeDatabase } from "@/db/runtime";
import { DIRECTORY_PAGE_SIZE, directoryPageCount, parseDirectoryPage } from "@/lib/directory-pagination";
import { redactPublicContact } from "@/lib/public-contact";
import { queryPublicProjectDirectory } from "@/projects/public-directory";
import { ProjectCard } from "@/components/discovery/ProjectCard";
import { ProjectExhibition } from "@/components/home/ProjectExhibition";
import styles from "@/components/discovery/discovery.module.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Explore projects",description:"Discover published student work and staff-curated projects across XR, software and creative technology." };
export default async function ProjectsPage({searchParams}:{searchParams:Promise<{q?:string;domain?:string;managed?:string;page?:string}>}) {
  if (!launch.showProjectsDirectory) notFound();
  const params = await searchParams;
  const q = typeof params.q === "string" ? redactPublicContact(params.q.trim().slice(0,500)) : "";
  const domain = typeof params.domain === "string" ? redactPublicContact(params.domain) : "";
  const managed = typeof params.managed === "string" ? redactPublicContact(params.managed) : "";
  const { items, total, page, domains } = await queryPublicProjectDirectory(getRuntimeDatabase(), {
    q, domain, managed, page: parseDirectoryPage(params.page),
  });
  const pageCount = directoryPageCount(total);
  const filtered = Boolean(q || domain || managed);
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (domain) query.set("domain", domain);
    if (managed) query.set("managed", managed);
    if (target > 1) query.set("page", String(target));
    return `/projects${query.size ? `?${query}` : ""}#project-results`;
  };
  return <main className={styles.page}>
    <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/">Home</Link> / Projects</nav>
    <p className="ui-eyebrow">The project index</p><h1 className={`ui-display ${styles.heading}`}>Ideas, brought<br /><em className="ui-display-accent">into the world.</em></h1>
    <p className={styles.intro}>Explore student work and staff-curated projects. Meet the contributors, see what they built, and discover the thinking behind it.</p>
    <form key={JSON.stringify([q,domain,managed])} className={styles.filters} role="search"><label>Search projects<input type="search" name="q" defaultValue={q} placeholder="Project, technology, or idea" maxLength={500} /></label><label>Discipline<select name="domain" defaultValue={domain}><option value="">All disciplines</option>{domains.map(d=><option key={d}>{d}</option>)}</select></label><label>Project collection<select name="managed" defaultValue={managed}><option value="">All projects</option><option value="STUDENT_MANAGED">Student projects</option><option value="ADMIN_MANAGED">Staff-curated</option></select></label><button className="ui-button ui-button-primary" type="submit">Find projects <span aria-hidden="true">&#8599;</span></button></form>
    <div id="project-results" className={styles.summary}><span>{total} {total===1 ? "project" : "projects"}{q ? ` matching “${q}”` : " to explore"}</span>{(q || domain || managed) && <Link href="/projects">Clear filters</Link>}<Link href="/showcase">Explore immersive showcases <span aria-hidden="true">&#8599;</span></Link></div>
    {!filtered && page === 1 && <ProjectExhibition projects={items.slice(0, 8)} />}
    <div className={styles.grid}>{items.map((project,index)=><ProjectCard key={project.id} project={project} index={(page - 1) * DIRECTORY_PAGE_SIZE + index} />)}</div>
    {pageCount > 1 && <nav className={styles.pager} aria-label="Project pages">
      {page > 1 && <Link className="ui-button" href={pageHref(page - 1)} prefetch={false}>Previous</Link>}
      <span>Page {page} of {pageCount}</span>
      {page < pageCount && <Link className="ui-button" href={pageHref(page + 1)} prefetch={false}>Next</Link>}
    </nav>}
    {!total && <div className="ui-empty"><h2>{filtered ? "No projects match these filters." : "The next idea is on its way."}</h2><p>{filtered ? "Try a broader search or clear your filters to explore all published work." : "Published student work and curated projects will appear here."}</p><Link href={filtered ? "/projects" : launch.showTalent ? "/talent" : "/showcase"}>{filtered ? "Clear filters" : launch.showTalent ? "Meet the talent" : "See the showcase"}</Link></div>}
  </main>;
}
