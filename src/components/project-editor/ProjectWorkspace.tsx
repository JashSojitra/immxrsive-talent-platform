import { launch } from "@/config/launch";
import Link from "next/link";
import type { ReactNode } from "react";
import { ProjectDetailMotion } from "@/components/project-detail/ProjectDetailMotion";
import styles from "./project-editor.module.css";

export function ProjectWorkspace({ title, accent, intro, children, audience = "student", compact = false }: { title: string; accent?: string; intro: string; children: ReactNode; audience?: "student" | "public" | "help"; compact?: boolean }) {
  return <ProjectDetailMotion>
    <a className={styles.skip} href="#project-workspace">Skip to project workspace</a>
    <div className={styles.workspace}>
      <nav className={styles.nav} aria-label="Breadcrumb">{audience === "help" ? <><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/help">Help &amp; resources</Link></> : audience === "public" ? <><Link href="/">Home</Link><span aria-hidden="true">/</span>{launch.showProjectsDirectory && <><Link href="/projects">Projects</Link><span aria-hidden="true">/</span></>}<span>Showcase</span></> : <><Link href="/student/dashboard">Student dashboard</Link><span aria-hidden="true">/</span><Link href="/student/projects">My Projects</Link></>}</nav>
      <section className={`${styles.hero} ${compact ? styles.heroCompact : ""}`}><p className={`ui-eyebrow ${styles.eyebrow}`}>{audience === "help" ? "Help & resources / Students" : audience === "public" ? "Project experiences / Showcase" : "Student workspace"}</p><h1 className="ui-display">{title}{accent && <> <em className="ui-display-accent">{accent}</em></>}</h1><p>{intro}</p></section>
      <div id="project-workspace" tabIndex={-1}>{children}</div>
    </div>
  </ProjectDetailMotion>;
}
