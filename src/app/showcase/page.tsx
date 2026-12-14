import { launch } from "@/config/launch";
import Link from "next/link";
import { getRuntimeDatabase } from "@/db/runtime";
import { ProjectWorkspace } from "@/components/project-editor/ProjectWorkspace";
import { featuredProjects, listPublicProjects } from "@/projects/public-directory";
import { ShowcaseGrid } from "@/components/showcase/ShowcaseGrid";
import { publicShowcases } from "@/studio/service";
import { safeEvidenceUrl } from "@/projects/evidence-url";
import styles from "@/components/project-editor/project-editor.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "XR showcase",
  description: "A curated collection of published ImmXrsive projects.",
};

export default async function Showcase() {
  const db = getRuntimeDatabase();
  const featured = featuredProjects(await listPublicProjects(db));
  const studioProjects = new Map((featured.length ? await publicShowcases(db) : []).map(project => [project.projectId, project]));
  const experiences = featured.flatMap(project => {
    const studio = studioProjects.get(project.id);
    const mediaUrl = studio && safeEvidenceUrl(studio.mediaUrl);
    const demoUrl = studio && safeEvidenceUrl(studio.demoUrl);
    return mediaUrl || demoUrl ? [{ project, mediaUrl, demoUrl }] : [];
  });
  return (
    <ProjectWorkspace audience="public" compact title="Made to be" accent="experienced." intro="Try each demo in your browser. Choose one to play it.">
      {featured.length > 0 ? <ShowcaseGrid items={featured.map(project => ({ id: project.id, title: project.title, domain: project.domain, description: project.description, poster: project.media[0], preview: project.preview }))} /> : (
        <section className="ui-empty" aria-labelledby="showcase-empty">
          <h2 id="showcase-empty">The next showcase is taking shape.</h2>
          <p>Staff picks will appear here.{launch.showProjectsDirectory ? " In the meantime, explore the full project directory." : " Check back soon, or propose a collaboration in the meantime."}</p>
          {launch.showProjectsDirectory && <Link className="ui-button" href="/projects">Browse all projects</Link>}
        </section>
      )}
      {experiences.length > 0 && <section className={styles.section} aria-labelledby="showcase-experiences">
        <h2 id="showcase-experiences">Launch featured experiences</h2>
        {experiences.map(({ project, mediaUrl, demoUrl }) => <article className={styles.card} key={project.id}>
          <h3 className="ui-card-title">{project.title}</h3>
          <div className={styles.actions}>
            {mediaUrl && <a href={mediaUrl} rel="noopener noreferrer" target="_blank">View media (external)</a>}
            {demoUrl && <a href={demoUrl} rel="noopener noreferrer" target="_blank">Launch demo (external)</a>}
          </div>
        </article>)}
      </section>}
    </ProjectWorkspace>
  );
}
