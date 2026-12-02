"use client";

import { usePathname } from "next/navigation";
import { CollaborationLink } from "./CollaborationLink";
import styles from "./site.module.css";

export function FloatingCollaboration() {
  const pathname = usePathname();
  if (/^\/(admin|studio|student)(\/|$)/.test(pathname) && pathname !== "/student/sign-in") return null;
  return <div className={styles.floatingCollaboration} data-floating-collaboration="" data-world-contact={pathname === "/world" ? "" : undefined}>
    <CollaborationLink className="ui-button ui-button-primary" />
  </div>;
}
