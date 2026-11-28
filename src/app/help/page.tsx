import type { Metadata } from "next";
import Link from "next/link";
import { ProjectWorkspace } from "@/components/project-editor/ProjectWorkspace";
import styles from "@/components/project-editor/project-editor.module.css";

export const metadata: Metadata = { title: "Help & resources", description: "Guides for students showcasing their work on ImmXrsive." };

export default function HelpPage() {
  return <ProjectWorkspace audience="help" title="Help &" accent="resources." intro="Short, practical guides for showing your work on ImmXrsive.">
    <article className={styles.card}><p className={`ui-eyebrow ${styles.eyebrow}`}>Students / Projects</p><h2><Link href="/help/projects">Add your project, step by step</Link></h2>
      <p>Add your GitHub repository, put your project online with Vercel or GitHub Pages, test the interactive demo, add screenshots or a video, and publish.</p></article>
    <article className={styles.card}><p className={`ui-eyebrow ${styles.eyebrow}`}>Students / Workspace</p><h2><Link href="/student/dashboard">Go to your student workspace</Link></h2>
      <p>Sign in with your student account to manage your profile and projects.</p></article>
  </ProjectWorkspace>;
}
