import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/admin/AdminShell";
import { LaunchCleanupPanel } from "@/admin/LaunchCleanupPanel";
import { launchCleanupDashboard } from "@/admin/launch-cleanup";
import { getAuthenticatedUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { ProjectError } from "@/projects/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Launch cleanup", robots: { index: false, follow: false } };

export default async function LaunchCleanupPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/admin/sign-in?callbackURL=%2Fadmin%2Flaunch-cleanup");
  const initial = await launchCleanupDashboard(getRuntimeDatabase(), user.id).catch(error => {
    if (error instanceof ProjectError && error.status === 403) redirect("/admin");
    throw error;
  });
  return <AdminShell title="Launch cleanup" role="platform_super_admin">
    <LaunchCleanupPanel initial={initial} />
  </AdminShell>;
}
