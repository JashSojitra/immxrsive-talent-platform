"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CollaborationLink } from "./CollaborationLink";
import styles from "./site.module.css";

const GAP = 12;

/** Keeps the World's top-placed button just below whatever the site header currently measures. */
function useHeaderClearance(active: boolean) {
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const header = document.querySelector<HTMLElement>("header");
    const measure = () => {
      const bottom = header && getComputedStyle(header).display !== "none" ? header.getBoundingClientRect().bottom : 0;
      setTop(Math.max(0, Math.round(bottom)) + GAP);
    };
    measure();
    const observer = header ? new ResizeObserver(measure) : null;
    if (header) observer!.observe(header);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure); };
  }, [active]);
  return active ? top : null;
}

/** On pages whose hero already has the collaboration button, the floating one waits until that button scrolls away. */
function useHeroButtonHidden(pathname: string) {
  const [state, setState] = useState<{ path: string; visible: boolean } | null>(null);
  useEffect(() => {
    const hero = document.querySelector("[data-hero-collaboration]");
    if (!hero) return;
    // Fires once straight away, then whenever the hero button enters or leaves the viewport.
    const observer = new IntersectionObserver(([entry]) => setState({ path: pathname, visible: entry.isIntersecting || entry.boundingClientRect.top > 0 }));
    observer.observe(hero);
    return () => observer.disconnect();
  }, [pathname]);
  // The homepage hero has its own button, so start hidden there until the observer reports.
  return state?.path === pathname ? state.visible : pathname === "/";
}

/** Hides the button while a demo player is on screen, so it never covers the demo's own controls. */
function useDemoOnScreen(pathname: string) {
  const [state, setState] = useState<{ path: string; visible: boolean } | null>(null);
  useEffect(() => {
    const seen = new Set<Element>(); const visible = new Set<Element>();
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target);
      setState({ path: pathname, visible: visible.size > 0 });
    }, { threshold: 0.25 });
    const scan = () => document.querySelectorAll("[data-demo-player]").forEach(el => { if (!seen.has(el)) { seen.add(el); io.observe(el); } });
    scan();
    // Players mount after the page loads (the demo starts on its own), so watch for them.
    const mo = new MutationObserver(scan); mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [pathname]);
  return state?.path === pathname && state.visible;
}

export function FloatingCollaboration() {
  const pathname = usePathname();
  const world = pathname === "/world";
  const top = useHeaderClearance(world);
  const heroVisible = useHeroButtonHidden(pathname);
  const demoOnScreen = useDemoOnScreen(pathname);
  const hidden = heroVisible || demoOnScreen;
  if (/^\/(admin|studio|student)(\/|$)/.test(pathname) && pathname !== "/student/sign-in") return null;
  return <div className={styles.floatingCollaboration} data-floating-collaboration="" data-world-contact={world ? "" : undefined}
    data-hidden={hidden ? "" : undefined} aria-hidden={hidden || undefined} inert={hidden || undefined}
    style={top === null ? undefined : { top: `calc(${top}px + env(safe-area-inset-top))` }}>
    <CollaborationLink className="ui-button ui-button-primary" compact />
  </div>;
}
