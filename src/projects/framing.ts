// Pure evaluation of a page's framing headers against ImmXrsive's origin. Modern browsers
// apply CSP frame-ancestors when present and ignore X-Frame-Options in that case.
export type FramingVerdict = { allowed: boolean; blockedBy: "frame-ancestors" | "x-frame-options" | null };

function matchesSource(source: string, app: URL): boolean {
  const s = source.trim();
  if (!s) return false;
  if (s === "*") return app.protocol === "https:" || app.protocol === "http:";
  if (/^'self'$/i.test(s) || /^'none'$/i.test(s)) return false; // 'self' is the framed site, never ImmXrsive
  if (/^[a-z][a-z0-9+.-]*:$/i.test(s)) return s.toLowerCase() === app.protocol || (s.toLowerCase() === "http:" && app.protocol === "https:");
  const m = s.match(/^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([^/:]+|\*)(?::(\d+|\*))?(\/.*)?$/i);
  if (!m) return false;
  const [, scheme, wildcard, host, port] = m;
  if (scheme && scheme.toLowerCase() !== app.protocol.slice(0, -1) && !(scheme.toLowerCase() === "http" && app.protocol === "https:")) return false;
  const appHost = app.hostname.toLowerCase(); const want = host.toLowerCase();
  if (wildcard ? !appHost.endsWith(`.${want}`) : want !== "*" && want !== appHost) return false;
  const appPort = app.port || (app.protocol === "https:" ? "443" : "80");
  return !port ? !app.port || appPort === (app.protocol === "https:" ? "443" : "80") : port === "*" || port === appPort;
}

export function framingVerdict(headers: { xFrameOptions?: string | null; contentSecurityPolicy?: string | null }, applicationOrigin: string): FramingVerdict {
  const app = new URL(applicationOrigin);
  // Several CSP headers arrive comma-joined; each policy is enforced independently.
  const directives = (headers.contentSecurityPolicy ?? "").split(",").flatMap(policy =>
    policy.split(";").map(d => d.trim()).filter(d => /^frame-ancestors(\s|$)/i.test(d)).slice(0, 1));
  if (directives.length) {
    const allowed = directives.every(d => d.split(/\s+/).slice(1).some(source => matchesSource(source, app)));
    return { allowed, blockedBy: allowed ? null : "frame-ancestors" };
  }
  const xfo = (headers.xFrameOptions ?? "").split(",").map(v => v.trim().toUpperCase()).filter(Boolean);
  // DENY and SAMEORIGIN refuse a cross-origin parent; ALLOW-FROM and junk values are ignored.
  if (xfo.some(v => v === "DENY" || v === "SAMEORIGIN")) return { allowed: false, blockedBy: "x-frame-options" };
  return { allowed: true, blockedBy: null };
}
