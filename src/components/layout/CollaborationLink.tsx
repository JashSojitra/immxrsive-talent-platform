import { INDUSTRY_INTAKE_URL } from "@/config/launch";

export function CollaborationLink({ className }: { className?: string }) {
  return <a className={className} href={INDUSTRY_INTAKE_URL} target="_blank" rel="noopener noreferrer">Propose a collaboration</a>;
}
