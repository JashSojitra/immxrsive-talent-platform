"use client";

import { useEffect, useState, type MouseEvent } from "react";
import admin from "./admin.module.css";

type Target = { id: string; label: string };

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "section";
const short = (text: string) => (text.length > 30 ? `${text.slice(0, 28).trimEnd()}…` : text);

/**
 * A sticky bar on every admin page that lists the page's own group titles (section headings and form
 * group legends) so staff can jump straight to one, plus a Save shortcut when the page marks a primary
 * action with `data-jump-action`. Built from the page itself, so new admin pages get it automatically.
 */
export function AdminJumpNav() {
  const [targets, setTargets] = useState<Target[]>([]);
  const [action, setAction] = useState<string | null>(null);
  useEffect(() => {
    const main = document.getElementById("admin-main"); if (!main) return;
    let frame = 0;
    const scan = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const used = new Set<string>(); const found: Target[] = [];
        main.querySelectorAll<HTMLElement>("h2, fieldset > legend").forEach(title => {
          if (title.closest("[data-jump-ignore], nav, dialog, [hidden]") || !title.offsetParent) return;
          const label = title.textContent?.replace(/\s+/g, " ").trim(); if (!label) return;
          const box = title.tagName === "LEGEND" ? title.parentElement! : title.closest("section") ?? title;
          if (!box.id) { let id = `jump-${slug(label)}`; for (let n = 2; document.getElementById(id) && document.getElementById(id) !== box; n++) id = `jump-${slug(label)}-${n}`; box.id = id; }
          if (used.has(box.id)) return; used.add(box.id);
          box.style.scrollMarginTop = "150px";
          found.push({ id: box.id, label: short(label) });
        });
        setTargets(current => (JSON.stringify(current) === JSON.stringify(found) ? current : found));
        setAction(main.querySelector<HTMLElement>("[data-jump-action]")?.dataset.jumpAction ?? null);
      });
    };
    scan();
    const observer = new MutationObserver(scan);
    observer.observe(main, { childList: true, subtree: true });
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  function jump(event: MouseEvent<HTMLAnchorElement>, id: string) {
    const target = document.getElementById(id); if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
    // Keyboard focus follows: the group's first usable field, or the group itself.
    const first = target.querySelector<HTMLElement>("input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled),a[href]");
    if (first) first.focus({ preventScroll: true });
    else { target.tabIndex = -1; target.focus({ preventScroll: true }); }
  }

  if (targets.length < 3) return null;
  return <nav className={admin.jumpNav} aria-label="Jump to section">
    <ul>{targets.map(t => <li key={t.id}><a href={`#${t.id}`} onClick={e => jump(e, t.id)}>{t.label}</a></li>)}</ul>
    {action && <button type="button" className={admin.jumpSave} onClick={() => document.getElementById("admin-main")?.querySelector<HTMLButtonElement>("[data-jump-action]")?.click()}>{action}</button>}
  </nav>;
}
