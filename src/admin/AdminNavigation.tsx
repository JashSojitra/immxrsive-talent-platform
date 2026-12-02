"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { canLaunchCleanup } from "./launch-cleanup-policy";
import admin from "./admin.module.css";

export function AdminNavigation({ role }: { role: string }) {
  const pathname = usePathname();
  const canManage = ["xr_admin", "platform_super_admin"].includes(role);
  const groups = [
    { label: "Content", links: [{ href: "/admin/updates", label: "Updates & Stories" }] },
    { label: "Projects", links: [
      { href: "/admin/projects", label: "Project library" },
      { href: "/admin/reviews", label: "Technical reviews" },
      { href: "/admin/demo-trust", label: "Demo player access" },
      ...(canManage ? [
        { href: "/admin/projects/new", label: "Create project" },
        { href: "/admin/maintainer-recovery", label: "Maintainer recovery" },
      ] : []),
    ] },
    { label: "People", links: [
      { href: "/admin/skills", label: "Skills" },
      ...(canManage ? [
        { href: "/admin/profile-claims", label: "Profile claims" },
        { href: "/admin/profiles", label: "Portfolio lifecycle" },
        { href: "/admin/merge-duplicates", label: "Merge duplicates" },
      ] : []),
    ] },
    { label: "Site & launch", links: [
      { href: "/admin/partners", label: "Partnerships & requests" },
      ...(canLaunchCleanup(role) ? [{ href: "/admin/launch-cleanup", label: "Launch cleanup" }] : []),
    ] },
    { label: "System", links: [
      { href: "/admin/activity", label: "Activity & audit" },
      { href: "/admin/diagnostics", label: "Diagnostics" },
      { href: "/admin/settings", label: "Settings" },
      ...(canManage ? [{ href: "/admin/imports/legacy", label: "Legacy import" }] : []),
      ...(role === "platform_super_admin" ? [{ href: "/admin/settings/access", label: "Staff access" }] : []),
    ] },
  ];
  return <nav className={admin.sidebar} aria-label="Administration">
    <Link href="/admin" aria-current={pathname === "/admin" ? "page" : undefined}>Overview</Link>
    {groups.map(group => <section key={group.label} aria-label={group.label} className={admin.navGroup}>
      <p>{group.label}</p>
      {group.links.map(link => {
        const active = pathname === link.href ||
          (link.href === "/admin/projects" ? pathname.startsWith("/admin/projects/") && !pathname.startsWith("/admin/projects/new") :
            link.href !== "/admin/settings" && pathname.startsWith(`${link.href}/`));
        return <Link href={link.href} key={link.href} aria-current={active ? "page" : undefined}>{link.label}</Link>;
      })}
    </section>)}
  </nav>;
}
