import { INDUSTRY_INTAKE_URL } from "@/config/launch";

/** Two overlapping speech bubbles: "let's talk about working together". */
export function CollaborationIcon({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M14 9a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v1a5 5 0 0 0 2.2 4.1L4.5 17l3.6-1.9H9a5 5 0 0 0 5-5Z" />
    <path d="M14.6 7.1A5 5 0 0 1 21 11.9v.6a5 5 0 0 1-2.2 4.1l.7 2.9-3.6-1.9H15a5 5 0 0 1-4.7-3.3" />
  </svg>;
}

export function CollaborationLink({ className, compact = false, hero = false }: { className?: string; compact?: boolean; hero?: boolean }) {
  return <a className={className} href={INDUSTRY_INTAKE_URL} target="_blank" rel="noopener noreferrer"
    aria-label={compact ? "Propose a collaboration" : undefined} data-hero-collaboration={hero ? "" : undefined}>
    {compact && <CollaborationIcon />}
    <span data-collaboration-label="">Propose a collaboration</span>
  </a>;
}
