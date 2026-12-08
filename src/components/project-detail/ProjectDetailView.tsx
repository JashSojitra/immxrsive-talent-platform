import { launch } from "@/config/launch";
import { AdminExperience, AdminExperienceExtras } from "@/admin/Experience";
import { ProjectStory } from "./ProjectStory";
import Link from "next/link";

import type { PublicProjectDetail } from "@/db/queries/project-detail";

import { ProjectDemo } from "./ProjectDemo";
import { ProjectGallery } from "./ProjectGallery";
import { ProjectDetailMotion } from "./ProjectDetailMotion";
import styles from "./project-detail.module.css";
const mediaTypeLabels: Record<string, string> = { playable: "Playable web URL", video: "Video / demo", source: "Source", fallback_image: "Fallback image", fallback_video: "Fallback video", fallback_link: "Fallback link", link: "Project link" };

export function ProjectDetailView({ project, preview = false }: { project: PublicProjectDetail; preview?: boolean }) {
  return (
    <ProjectDetailMotion>
      <a className={styles.skipLink} href="#project-evidence">Skip to project evidence</a>
      <div className={styles.spatialBackdrop} aria-hidden="true"><span /><span /><span /></div>
      {preview ? <aside className={styles.preview}><strong>Private preview — saved project</strong><p>This preview does not publish the project. Contributor links are shown for published profiles.</p><Link href={project.managementMode === "ADMIN_MANAGED" ? `/admin/projects/${project.id}/edit` : `/student/projects/${project.id}/edit`}>Return to editor</Link></aside> : null}

      <header className={styles.siteHeader} data-project-nav>
        <nav aria-label="Breadcrumb">
          <Link href={launch.showProjectsDirectory ? "/projects" : "/showcase"}>{launch.showProjectsDirectory ? "Projects" : "Showcase"}</Link>
          <span aria-current="page">Project</span>
        </nav>
      </header>

      <div id="project-evidence">
        {project.adminPresentation ? <AdminExperience key={`${project.id}-${JSON.stringify(project.adminPresentation)}-${JSON.stringify(project.demo)}`} content={project.adminPresentation} screenshots={project.screenshots} trusted={project.demo?.trusted} availability={project.demo?.availability} replacementUrl={project.demo?.replacementUrl} /> : <><ProjectDemo key={`${project.id}-${JSON.stringify(project.assets)}-${JSON.stringify(project.demo)}`} title={project.title} assets={project.assets} demo={project.demo} /><ProjectGallery images={project.screenshots ?? []} /></>}
        {/* The demo comes first on the page; title, description and story follow it. */}
        <section className={styles.titleBar} aria-labelledby="project-title">
          <p className={`ui-eyebrow ${styles.domain}`} data-project-lead>{project.domain}</p>
          <h1 id="project-title" data-project-title className="ui-display">{project.title}</h1>
          <p className={styles.description} data-project-lead>{project.description}</p>
        </section>
        {project.adminPresentation ? <ProjectStory story={{ problem: project.adminPresentation.storyProblem, audience: project.adminPresentation.storyAudience, demo: project.adminPresentation.storyDemo, whyXr: project.adminPresentation.storyWhyXr, outcome: project.adminPresentation.storyOutcome, note: project.adminPresentation.storyNote }} /> : null}
        {project.adminPresentation ? <AdminExperienceExtras content={project.adminPresentation} screenshots={project.screenshots} availability={project.demo?.availability} /> : null}
        <section className={styles.hero} aria-label="Project details">
          <div className={styles.heroIndex} data-project-index>
            <span>Project collection</span>
            <strong>{project.managementMode === "ADMIN_MANAGED" ? "Staff-curated" : "Student project"}</strong>
          </div>
          <div className={styles.heroBody}>
            <dl className={styles.heroMeta} data-project-meta>
              <div><dt>Collection</dt><dd>{project.managementMode === "ADMIN_MANAGED" ? "Staff-curated" : "Student-managed"}</dd></div>
              {project.contributors.length ? <div><dt>Contributors</dt><dd>{project.contributors.length}</dd></div> : null}
              {project.technologies.length ? <div><dt>Technologies</dt><dd>{project.technologies.length}</dd></div> : null}
              {project.projectStatus ? <div><dt>Status</dt><dd>{({ in_progress: "In progress", completed: "Completed", on_hold: "On hold" } as Record<string, string>)[project.projectStatus] ?? project.projectStatus}</dd></div> : null}
              {project.projectDate ? <div><dt>Project date</dt><dd>{project.projectDate}</dd></div> : null}
            </dl>
          </div>
        </section>
        {/* Only what was supplied: empty context lines and sections stay hidden. */}
        {project.adminPresentation && (project.adminPresentation.institution || project.adminPresentation.tools.length || project.adminPresentation.startDate) ? <section className={styles.technologySection}><h2>Project context</h2>
          {project.adminPresentation.institution ? <p>{project.adminPresentation.institution}</p> : null}
          {project.adminPresentation.tools.length ? <p>Tools / frameworks: {project.adminPresentation.tools.join(", ")}</p> : null}
          {project.adminPresentation.startDate ? <p>Project dates: {project.adminPresentation.startDate} — {project.adminPresentation.endDate || "Ongoing"}</p> : null}
        </section> : null}
        {project.technologies.length ? <section className={styles.technologySection} aria-labelledby="technologies-title" data-project-section>
          <SectionHeading index="02" label="Technology system" id="technologies-title">
            Built with a<br /><em>project stack.</em>
          </SectionHeading>
          <div className={styles.sectionBody} data-project-reveal>
            <p>
              These are technologies used by the project. They are not the skills of every contributor.
            </p>
            <ol className={styles.technologyList} aria-label={`${project.title} project technologies`}>
              {project.technologies.map((technology, index) => (
                <li key={technology}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{technology}</strong>
                </li>
              ))}
            </ol>
          </div>
        </section> : null}

        {project.contributors.length ? <section className={styles.contributorSection} aria-labelledby="contributors-title" data-project-section>
          <SectionHeading index="03" label="Contributors" id="contributors-title">
            Roles make the<br /><em>work legible.</em>
          </SectionHeading>
          <p className={styles.sectionLead} data-project-reveal>
            Contributor roles describe work on this project. Individual skills live only on each published student profile.
          </p>
          <ol className={styles.contributorList} aria-label={`${project.title} contributors`}>
            {project.contributors.map((contributor, index) => (
              <li key={contributor.studentId} data-project-contributor>
                <span className={styles.contributorIndex}>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <span className={styles.roleLabel}>Contributor role</span>
                  <strong className={styles.role}>{contributor.role}</strong>
                  {contributor.statement ? <p>{contributor.statement}</p> : null}
                </div>
                <div className={styles.contributorIdentity}>
                  {contributor.profileUrl && contributor.name ? (
                    <Link href={contributor.profileUrl}>
                      <span>{contributor.name}</span>
                      <small>{contributor.headline}</small>
                      <b aria-hidden="true">↗</b>
                    </Link>
                  ) : (
                    <div aria-label={`Public profile unavailable for contributor ${index + 1}`}>
                      <span>{contributor.name || "Public profile unavailable"}</span>
                      <small>{project.managementMode === "ADMIN_MANAGED" ? "Descriptive project credit" : "Contributor relationship retained"}</small>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section> : null}

        {project.assets.length ? <section className={styles.assetsSection} aria-labelledby="assets-title" data-project-section>
          <SectionHeading index="04" label="Project evidence" id="assets-title">
            Follow the<br /><em>supplied links.</em>
          </SectionHeading>
          <div className={styles.sectionBody} data-project-reveal>
            <p>External evidence is provided as supplied and is not fetched or validated during page rendering.</p>
            {(
              <ul className={styles.assetList} aria-label={`${project.title} public assets`}>
                {project.assets.map((asset, index) => (
                  <li key={`${asset.type}-${asset.url}-${index}`}>
                    <a href={asset.url} target="_blank" rel="noopener noreferrer">
                      <span><small>{mediaTypeLabels[asset.type] ?? asset.type}</small>{asset.label}</span>
                      <span aria-hidden="true">↗</span>
                      <span className={styles.visuallyHidden}>(opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section> : null}
      </div>

      {!preview ? <section className={styles.inquirySection} aria-labelledby="inquiry-title" data-project-section>
        <p className={styles.chapter} data-project-reveal>05 / Employer action</p>
        <h2 id="inquiry-title" data-project-reveal>
          Interested in collaborating<br />around <em>this project?</em>
        </h2>
        <p data-project-reveal>
          Send a project-specific inquiry with this project context attached automatically.
        </p>
        <Link className={styles.inquiryCta} href={`/inquiry/project/${project.id}`} data-project-reveal>
          Project inquiry for {project.title} <span aria-hidden="true">↗</span>
        </Link>
      </section> : null}


    </ProjectDetailMotion>
  );
}

function SectionHeading({
  index,
  label,
  id,
  children,
}: {
  index: string;
  label: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.sectionHeading} data-project-reveal>
      <p className={styles.chapter}>{index} / {label}</p>
      <h2 id={id}>{children}</h2>
    </div>
  );
}
