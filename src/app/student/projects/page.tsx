import Link from "next/link";
import { requireVerifiedStudent } from "@/auth/server";
import { DeleteProjectButton } from "@/components/project-editor/DeleteProjectButton";
import { ProjectWorkspace } from "@/components/project-editor/ProjectWorkspace";
import styles from "@/components/project-editor/project-editor.module.css";
import { getRuntimeDatabase } from "@/db/runtime";
import { getPrivateStudentProfile } from "@/profile/service";
import { listMaintainedProjects, listProjectRelationships } from "@/projects/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Projects", robots: { index: false, follow: false } };

export default async function MyProjectsPage() {
  const { user } = await requireVerifiedStudent("/student/projects");
  const db = getRuntimeDatabase();
  const profile = await getPrivateStudentProfile(db, user.id);
  const actor = { db, actorUserId: user.id };
  const relationships = profile ? await listProjectRelationships(actor) : [];
  const relationshipIds = new Set(relationships.map(project => project.id));
  const maintained = (await listMaintainedProjects(actor))
    .filter(project => !relationshipIds.has(project.id))
    .map(project => ({ ...project, isMaintainer: true, state: null, description: "" }));
  const projects = [...relationships, ...maintained];
  return <ProjectWorkspace title="My projects." intro="A workspace for the things you make. Manage your projects, shape your contributions and choose what to publish.">
    {profile && <div className={styles.actions}><Link className={styles.primary} href="/student/projects/new">Add Project <span aria-hidden="true">↗</span></Link><Link href="/student/project-invitations">Invitations &amp; shared projects</Link><Link href="/help/projects">How to add a project</Link></div>}
    {projects.length > 0 && <p className={`ui-eyebrow ${styles.eyebrow}`}>{projects.filter(project => project.state === "accepted" || project.isMaintainer).length} active projects · {relationships.filter(project => project.state === "pending").length} pending invitations</p>}
    {projects.map(project => <article className={styles.card} key={project.id}>
      <p className={`ui-eyebrow ${styles.eyebrow}`}>{project.publicationStatus === "published" ? "Published" : "Private draft"} / {project.isMaintainer ? "Maintainer" : project.state === "accepted" ? "Contributor" : project.state === "pending" ? "Invitation pending" : project.state === "declined" ? "Invitation declined" : "Past contributor"}</p>
      <h2><Link href={`/student/projects/${project.id}/${project.isMaintainer ? "edit" : "team"}`}>{project.title}</Link></h2>
      {project.description && <p>{project.description}</p>}
      <div className={styles.actions}>
        {project.isMaintainer && <><Link href={`/student/projects/${project.id}/edit`}>Edit project</Link><Link href={`/student/projects/${project.id}/showcase`}>XR showcase request &amp; status</Link><Link href={`/student/projects/${project.id}/requests`}>Industry &amp; verification requests</Link></>}
        <Link href={`/student/projects/${project.id}/team`}>{project.state === "pending" ? "Review invitation" : "Contribution & team"}</Link>
        {project.isMaintainer && <DeleteProjectButton projectId={project.id} title={project.title} />}
        {project.publicationStatus === "published" && <Link href={`/projects/${project.id}`}>View public project</Link>}
      </div>
    </article>)}
    {profile && !projects.length && <section className={styles.card}><h2>Start with something you made.</h2><p>Add a private project, describe your contribution and collect evidence of your work. You can invite collaborators before publishing.</p><Link href="/student/projects/new">Create your first project ↗</Link></section>}
    {!profile && <section className={styles.card}><h2>Create a student profile</h2><p>Create a profile to start a project or accept contributor invitations. Your profile can remain unpublished.</p><Link href="/student/profile/edit">Create private profile ↗</Link></section>}
  </ProjectWorkspace>;
}
