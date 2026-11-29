import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { AdminShell } from "@/admin/AdminShell";
import { DemoTrust } from "@/admin/DemoTrust";
import { canManage } from "@/admin/policy";
import { adminIdentity, lockStaff } from "@/admin/service";
import { applicationOrigin, listDemoTrust } from "@/projects/demo-trust";
import { ProjectError } from "@/projects/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo player access", robots: { index: false, follow: false } };

export default async function DemoTrustPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect(`/admin/sign-in?callbackURL=${encodeURIComponent("/admin/demo-trust")}`);
  const db = getRuntimeDatabase();
  let identity;
  try { identity = await adminIdentity(db, user.id); }
  catch (e) { if (!(e instanceof ProjectError) || e.status !== 403) throw e; return <AdminShell title="Administrator access required" role="no staff role"><p>Your signed-in account has no administrator access.</p><Link href="/student/dashboard">Return to your account</Link></AdminShell>; }
  const rows = await listDemoTrust(db, user.id, applicationOrigin(), lockStaff);
  return <AdminShell title="Demo player access" role={identity.role}>
    <p>Every project demo plays in the <strong>standard player</strong>: the site runs scripts in an isolated frame with no access to browser storage, cookies, forms, popups or fullscreen. Many apps work there; apps that save state in the browser, submit forms or open sign-in windows do not.</p>
    <p>The <strong>full player</strong> lets a reviewed site keep its own origin, so storage, forms, popups, downloads, fullscreen and WebXR work. It never grants camera, microphone, location, payment or USB, and it can never navigate ImmXrsive. Enable it only after opening the site yourself and confirming it belongs to the student and contains nothing harmful. Access is tied to the exact URL: if the demo URL changes, the project returns to the standard player automatically.</p>
    <DemoTrust rows={rows.map(r => ({ ...r, events: r.events.map(e => ({ ...e, createdAt: e.createdAt.toISOString() })) }))} canEdit={canManage(identity.role)} />
  </AdminShell>;
}
