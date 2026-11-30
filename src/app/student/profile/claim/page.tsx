import { OwnerLifecycleControls } from "@/profile/LifecycleControls";
import type { Metadata } from "next";
import Link from "next/link";
import { requireVerifiedStudent } from "@/auth/server";
import { ClaimForm } from "@/claims/Forms";
import { listStudentClaims } from "@/claims/service";
import { getRuntimeDatabase } from "@/db/runtime";
import styles from "@/components/project-editor/project-editor.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Claim an imported profile", robots: { index: false, follow: false } };

export default async function ClaimProfilePage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { user } = await requireVerifiedStudent("/student/profile/claim");
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 120) : "";
  const { legacy, hasPrivateProfile, candidates, history, hasMore } = await listStudentClaims(getRuntimeDatabase(), user.id, query);
  const pendingIds = new Set(history.filter(claim => claim.status === "pending").map(claim => claim.studentId));

  return <main className={styles.workspace}>
    <Link href="/student/dashboard">Student dashboard</Link>
    <h1>Claim an imported profile</h1>
    {legacy ? <><p>You own {legacy.publicationStatus === "published" ? <Link href={`/students/${legacy.id}`}>{legacy.name}</Link> : legacy.name}.</p><OwnerLifecycleControls profile={{ retired: Boolean(legacy.retiredAt), availabilityState: legacy.availabilityState, availabilityLastConfirmed: legacy.availabilityLastConfirmed }} importedPublication={legacy.publicationStatus} /></>
      : hasPrivateProfile ? <p>Your account already owns a profile.</p>
      : <>
        <form action="/student/profile/claim" method="get" className={styles.section}>
          <label>Search by profile name <input name="q" defaultValue={query} maxLength={120} /></label>
          <button className="ui-button" type="submit">Search</button>
        </form>
        {candidates.map(profile => <article className={styles.card} key={profile.id}>
          <h2><Link href={`/students/${profile.id}`}>{profile.name}</Link></h2>
          <p>{profile.matches ? "Matches your verified email" : "Needs staff review"}</p>
          {pendingIds.has(profile.id) ? <p>Claim submitted</p> : <ClaimForm kind="student" studentId={profile.id} />}
        </article>)}
        {!candidates.length && <p>No unclaimed imported profiles found.</p>}
        {hasMore && <p>Search by name to narrow the results.</p>}
      </>}
    {history.length > 0 && <section>
      <h2>Your claim history</h2>
      <ul>{history.map(claim => <li key={claim.id}>{claim.name} · {claim.status === "pending" ? "Needs staff review" : claim.status === "approved" ? "Approved" : "Rejected"}</li>)}</ul>
    </section>}
  </main>;
}
