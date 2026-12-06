import { getTechnologyVocabulary } from "@/skills/service";
import { AdminSkills } from "@/admin/SkillManager";
import { adminSkills } from "@/admin/skills";
import { MaintainerRecovery, MergeDuplicates } from "@/admin/RecoveryControls";
import { mergeChoices } from "@/admin/record-merge";
import { recoveryProjects } from "@/admin/maintainer-recovery";
import { StaffLifecycleControl } from "@/profile/LifecycleControls";
import { searchLifecycleProfiles } from "@/profile/lifecycle";
import { ClaimForm } from "@/claims/Forms";
import { listStaffClaims } from "@/claims/service";
import { LegacyImportPanel } from "@/admin/LegacyImportPanel";
import { eq, and, isNull } from "drizzle-orm";
import { projects } from "@/db/schema";
import { DemoAvailabilityEditor } from "@/components/project-editor/DemoAvailabilityEditor";
import { queryDemoAvailability, queryDemoPresentation } from "@/projects/demo-presentation";
import { hideRetiredDemo } from "@/db/queries/project-detail";
import { recentDiagnostics } from "@/lib/diagnostics";
import { approvedInstitutionalDomains } from "@/verification/config";
import { staffArticles } from "@/updates/service";
import { ArticleEditor } from "@/updates/Editor";
import { ArticleList } from "@/updates/List";
import { staffInquiryTotals, staffQueue } from "@/partners/service";
import { PartnerStaff } from "@/partners/Staff";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { accessList, adminActivity, adminDetail, adminIdentity, adminList } from "@/admin/service";
import { canManage } from "@/admin/policy";
import { projectPresentation } from "@/admin/public";
import { AdminShell } from "@/admin/AdminShell";
import { AdminEditor } from "@/admin/Editor";
import { AdminAccess } from "@/admin/Access";
import { AdminProjectList } from "@/admin/ProjectList";
import { ProjectDetailView } from "@/components/project-detail/ProjectDetailView";
import { ProjectError } from "@/projects/service";
import styles from "@/components/project-editor/project-editor.module.css";
import admin from "@/admin/admin.module.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administration", robots: { index: false, follow: false } };
export default async function AdminPage({ params, searchParams }: { params: Promise<{ section?: string[] }>; searchParams: Promise<{ status?: string; q?: string | string[]; sort?: string }> }) {
  const { section = [] } = await params;
  const path = `/admin${section.length ? `/${section.join("/")}` : ""}`;
  const user = await getAuthenticatedUser();
  if (!user) redirect(`/admin/sign-in?callbackURL=${encodeURIComponent(path)}`);
  const db = getRuntimeDatabase();
  let identity;
  try { identity = await adminIdentity(db, user.id); }
  catch (e) { if (!(e instanceof ProjectError) || e.status !== 403) throw e; return <AdminShell title="Administrator access required" role="no staff role"><p>Your signed-in account has no administrator access. Ask a platform super administrator to grant an appropriate role using your internal account ID.</p><p>Internal account ID: <code>{user.id}</code></p><Link href="/student/dashboard">Return to your account</Link></AdminShell>; }
  const shell = (title: string, children: React.ReactNode) => <AdminShell title={title} role={identity.role}>{children}</AdminShell>;
  if (section.join("/") === "skills") return shell("Skills", <AdminSkills initial={await adminSkills(db, user.id)} editable={canManage(identity.role)} />);
  if (section.join("/") === "merge-duplicates") {
    return shell("Merge duplicates", canManage(identity.role)
      ? <MergeDuplicates choices={await mergeChoices(db, user.id)} />
      : <p>XR administrator or platform super administrator access is required.</p>);
  }
  if (section.join("/") === "maintainer-recovery") {
    return shell("Project maintainer recovery", canManage(identity.role)
      ? <MaintainerRecovery projects={await recoveryProjects(db, user.id)} />
      : <p>XR administrator or platform super administrator access is required.</p>);
  }
  if (section.join("/") === "profiles") {
    if (!canManage(identity.role)) return shell("Portfolio lifecycle", <p>XR administrator or platform super administrator access is required.</p>);
    const { q } = await searchParams;
    const query = typeof q === "string" ? q.trim().slice(0, 120) : "";
    const profiles = query ? await searchLifecycleProfiles(db, user.id, query) : [];
    return shell("Portfolio lifecycle", <>
      <form action="/admin/profiles" method="get">
        <label>Profile name <input name="q" defaultValue={query} maxLength={120} required /></label>
        <button className="ui-button" type="submit">Search</button>
      </form>
      {query && !profiles.length && <p>No matching portfolios.</p>}
      {profiles.map(profile => <article className={styles.card} key={`${profile.kind}:${profile.id}`}>
        <h2>{profile.name}</h2>
        <p>{profile.kind === "legacy" ? "Imported" : "Self-service"} · {profile.retiredAt ? "Retired" : profile.publicationStatus}</p>
        <StaffLifecycleControl id={profile.id} kind={profile.kind} retired={Boolean(profile.retiredAt)} />
      </article>)}
    </>);
  }
  if (section.join("/") === "profile-claims") {
    if (!canManage(identity.role)) return shell("Profile claims", <p>XR administrator or platform super administrator access is required.</p>);
    const { pending, owned } = await listStaffClaims(db, user.id);
    return shell("Profile claims", <>
      <h2>Pending claims</h2>
      {!pending.length && <p>No pending profile claims.</p>}
      {pending.map(claim => <article className={styles.card} key={claim.id}>
        <h3><Link href={`/students/${claim.studentId}`}>{claim.name}</Link></h3>
        <p>Claimant account reference <code>{claim.claimantUserId}</code></p>
        {claim.ownerUserId && <p>This profile already has an owner. Use reassignment to change ownership.</p>}
        <ClaimForm kind="decision" claimId={claim.id} canApprove={!claim.ownerUserId && claim.claimantUserId !== user.id} />
      </article>)}
      <h2>Recover or reassign ownership</h2>
      <p>Ask the new owner for the account reference shown in their student dashboard. Their Algoma affiliation must be verified.</p>
      {!owned.length && <p>No imported profiles have an owner.</p>}
      {owned.map(profile => profile.ownerUserId && <article className={styles.card} key={profile.studentId}>
        <h3>{profile.name}</h3>
        <p>Current owner account reference <code>{profile.ownerUserId}</code></p>
        <ClaimForm kind="reassign" studentId={profile.studentId} expectedOwnerUserId={profile.ownerUserId} />
      </article>)}
      <Link href="/admin/activity">View audit activity</Link>
    </>);
  }
  if (section.join("/") === "imports/legacy") {
    return shell("Legacy import", canManage(identity.role)
      ? <LegacyImportPanel />
      : <p>XR administrator or platform super administrator access is required.</p>);
  }
  if (section.join("/") === "diagnostics") {
    const entries = await recentDiagnostics(db, user.id);
    return shell("Diagnostics", <>
      <p>Up to 100 recent failures from the last 30 days.</p>
      {entries.length ? <ul>{entries.map(entry => <li className={styles.card} key={entry.requestId}>
        <h2>{entry.integration}</h2>
        <p>{entry.message} <strong>{entry.errorClass}</strong></p>
        <p><code>{entry.route}</code></p>
        <p><time dateTime={entry.createdAt.toISOString()}>{entry.createdAt.toISOString()}</time> · Request <code>{entry.requestId}</code></p>
      </li>)}</ul> : <p>No recent diagnostic entries.</p>}
    </>);
  }
  if (section[0] === "demo-availability" && section.length === 2 && canManage(identity.role)) {
    const [project] = await db.select({ id: projects.id, title: projects.title }).from(projects).where(and(eq(projects.id, section[1]), isNull(projects.deletedAt)));
    if (!project) notFound();
    return shell(project.title, <DemoAvailabilityEditor projectId={project.id} initial={await queryDemoAvailability(db, project.id)} />);
  }
  if (section.join("/") === "partners") {
    const [queue, inquiries] = await Promise.all([staffQueue(db, user.id), staffInquiryTotals(db, user.id)]);
    return shell("Partnerships & review tasks", <>
      <section id="inquiries">
        <h2>Inquiries</h2>
        <p>{inquiries.contextual} contextual · {inquiries.partner} partner</p>
      </section>
      <PartnerStaff data={queue} />
    </>);
  }
  if (section[0] === "updates") {
    const rows = await staffArticles(db, user.id);
    if (section.length === 1) return shell("Updates & Stories", <ArticleList rows={rows} />);
    if (section.length !== 2) notFound();
    if (section[1] === "new") return shell("Create a post", canManage(identity.role) ? <ArticleEditor /> : <p>Administrator access is required to create posts.</p>);
    const post = rows.find(a => a.id === section[1]); if (!post) notFound();
    return shell("Edit post", <ArticleEditor initial={{ ...post, studentApprovedAt: post.studentApprovedAt?.toISOString() ?? null }} canEdit={canManage(identity.role)} />);
  }
  if (!section.length) {
    const [data, events, queue, articles, inquiries] = await Promise.all([
      adminList(db, user.id, true),
      adminActivity(db, user.id),
      staffQueue(db, user.id),
      staffArticles(db, user.id),
      staffInquiryTotals(db, user.id),
    ]);
    const managed = data.projects.filter(project => project.managementMode === "ADMIN_MANAGED");
    const summary = [
      { href: "/admin/reviews", label: "Pending reviews", count: managed.filter(p => p.lifecycle === "draft" || p.lifecycle === "unpublished").length },
      { href: "/admin/projects?status=published", label: "Published projects", count: data.projects.filter(p => p.lifecycle === "published").length },
      { href: "/admin/updates", label: "Stories & updates", count: articles.length },
      { href: "/admin/partners#inquiries", label: "Inquiries", count: inquiries.contextual + inquiries.partner },
      { href: "/admin/projects?sort=showcase", label: "Featured items", count: data.projects.filter(p => p.featured).length },
    ];
    return shell("Your platform at a glance.", <>
      <nav className={`${admin.metrics} ${admin.summaryMetrics}`} aria-label="Dashboard summary">
        {summary.map(metric => <Link key={metric.href} href={metric.href}><strong>{metric.count}</strong>{metric.label}</Link>)}
      </nav>
      <div className={styles.actions}>
        {canManage(identity.role) && <><Link href="/admin/projects/new">Create project</Link><Link href="/admin/projects/new#intake-repository">Import repository</Link></>}
        <Link href="/admin/reviews">Review technical readiness</Link>
      </div>
      <h2>Managed projects by status</h2>
      <div className={admin.metrics}>
        {["draft", "published", "unpublished", "archived"].map(state => <Link key={state} href={`/admin/projects?status=${state}`}><strong>{managed.filter(p => p.lifecycle === state).length}</strong>{state}</Link>)}
      </div>
      <h2>Staff work queue</h2>
      <div className={`${admin.metrics} ${admin.queueMetrics}`}>
        <Link href="/admin/partners#verification"><strong>{queue.requests.filter(r => r.request.kind === "verification" && r.request.status === "pending").length}</strong>Verification requests</Link>
        <Link href="/admin/partners#companies"><strong>{queue.companies.filter(c => c.status === "draft").length + queue.imports.length}</strong>Company drafts / imports</Link>
        <Link href="/admin/partners#association"><strong>{queue.requests.filter(r => r.request.kind === "association" && r.request.status === "pending").length}</strong>Association requests</Link>
      </div>
      <h2>Recently updated</h2>
      <AdminProjectList rows={managed.slice(0, 6)} />
      <h2>Recent activity</h2>
      <EventList events={events.slice(0, 5)} />
    </>);
  }
  if (section[0] === "projects") {
    if (section.length === 1) { const data = await adminList(db, user.id, true, true); const { status: filter, sort } = await searchParams; return shell("Project library", <><p>Choose featured projects and their display order. Students continue to manage their own project content.</p>{canManage(identity.role) && <Link href="/admin/projects/new">Create / import project</Link>}<AdminProjectList rows={data.projects} canCurate={canManage(data.role)} initialSort={sort === "showcase" ? "showcase" : "updated"} initialStatus={["draft", "published", "unpublished", "archived", "deleted"].includes(filter ?? "") ? filter : "all"} /></>); }
    if (section[1] === "new" && section.length === 2) return shell("Create a project", canManage(identity.role) ? <AdminEditor vocabulary={await getTechnologyVocabulary(db)} approvedDomains={[...approvedInstitutionalDomains()]} role={identity.role} /> : <p>Your curator role can review existing projects. Creation requires XR admin or platform super admin access.</p>);
    if (section.length > 3 || section[2] && !["edit", "preview", "demo"].includes(section[2])) notFound();
    let detail;
    try { detail = await adminDetail(db, user.id, section[1]); } catch (e) { if (e instanceof ProjectError && e.status === 404) notFound(); throw e; }
    if (section[2] === "preview") {
      const { liveUrl } = detail.detail.content;
      const demo = await queryDemoPresentation(db, detail.project.id, liveUrl ? [{ type: "playable", url: liveUrl }] : []);
      return <ProjectDetailView project={hideRetiredDemo({ ...projectPresentation(detail.project.id, detail.detail.content), screenshots: detail.screenshots, demo })} preview />;
    }
    return shell(detail.project.title, <><AdminEditor vocabulary={await getTechnologyVocabulary(db)} approvedDomains={[...approvedInstitutionalDomains()]} creditStatuses={detail.creditStatuses} initial={detail.detail.content} record={{ id: detail.project.id, version: detail.project.version, lifecycle: detail.detail.lifecycle }} role={detail.role} focusDemo={section[2] === "demo"} />{canManage(detail.role) && <DemoAvailabilityEditor projectId={detail.project.id} initial={await queryDemoAvailability(db, detail.project.id)} />}<h2>Project activity</h2><EventList events={detail.events} /></>);
  }
  if (section.join("/") === "activity") return shell("Activity ledger", <><p>The latest 100 staff actions, with reasons and saved revisions for traceability.</p><EventList events={await adminActivity(db, user.id)} /></>);
  if (section.join("/") === "reviews") {
    const data = await adminList(db, user.id);
    return shell("Technical reviews", <><p>Review draft presentations and test hosted experiences before publication. These checks are advisory; administrator publishing has no student approval queue.</p><AdminProjectList rows={data.projects.filter(p => p.lifecycle === "draft" || p.lifecycle === "unpublished")} /></>);
  }
  if (section.join("/") === "settings/access") {
    if (identity.role !== "platform_super_admin") return shell("Staff access", <p>Platform super administrator access is required.</p>);
    return shell("Staff access", <AdminAccess initial={await accessList(db, user.id)} />);
  }
  if (section.join("/") === "settings") return shell("Administration settings", <><p>Signed in as {user.name}. Internal account ID: <code>{user.id}</code></p><p>Role: {identity.role}. Role changes take effect on each protected operation.</p><h2>Publishing policy</h2><p>Administrator-managed projects can be published directly. Student-managed projects and their XR Studio approvals remain owner-controlled. Demo hosting and adaptations happen outside this application.</p><h2>Operational setup</h2><p>First-super-admin bootstrap and environment changes require a separately authorized operator. The release includes administrator operations, intake and release guides under docs/admin-onboarding-*.md.</p>{identity.role === "platform_super_admin" && <Link href="/admin/settings/access">Manage staff access</Link>}</>);
  notFound();
}
function EventList({ events }: { events: Awaited<ReturnType<typeof adminActivity>> }) {
  return <>{events.map(e => <article className={styles.card} key={e.id}><h3>{e.action.replaceAll("_", " ")}</h3><p>{e.note || "No additional note"}</p><small>{new Date(e.createdAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" })}</small>{e.projectId && <p><Link href={`/admin/projects/${e.projectId}`}>Open project</Link></p>}<details><summary>Audit details & saved revision</summary><p>Actor account: <code>{e.actorUserId}</code></p><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(e.snapshot, null, 2)}</pre></details></article>)}{!events.length && <p>No administrator activity yet.</p>}</>;
}
