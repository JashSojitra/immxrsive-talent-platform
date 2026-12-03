"use client";
import { Carousel_001 } from "@/components/v1/skiper47";
import styles from "@/components/v1/skiper.module.css";
import { isReviewRecord } from "./featured-content";
export type ExhibitionProject = { id: string; title: string; domain: string; description: string; technologies?: string[]; media: { url: string; alt: string }[] };
export function ProjectExhibition({ projects, curated = false }: { projects: ExhibitionProject[]; curated?: boolean }) {
  if (!curated) projects = projects.filter(project => !isReviewRecord(project.title));
  if (!projects.length) return null;
  // On the showcase the page title already introduces the collection, so the carousel starts straight away.
  return <section className={styles.exhibition} {...(curated ? { "aria-label": "Showcase collection" } : { "aria-labelledby": "exhibition-title" })}>
    {!curated && <>
      <p className="ui-eyebrow">Published work / A closer encounter</p>
      <h2 id="exhibition-title">Enter the collection.</h2>
      <p>Drag or swipe through published projects. Use the arrows, pagination, or keyboard to explore. Each card opens the project and its evidence.</p>
    </>}
    <Carousel_001 images={projects.map(project => ({ src: project.media[0]?.url, alt: project.media[0]?.alt ?? "", title: project.title, domain: project.domain, description: project.description, technologies: project.technologies, href: `/projects/${encodeURIComponent(project.id)}` }))} showPagination showNavigation loop={false} />
  </section>;
}
