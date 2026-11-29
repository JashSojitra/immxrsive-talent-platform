import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { framingVerdict } from "./framing";
import { isApplicationOrigin, mayEmbedDemo } from "./evidence-url";

// Header-only reachability check for a student/staff-entered demo URL. It never reads a
// body, never sends cookies or credentials, and connects only to public addresses.
const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(net, bits, "ipv4");
// No ::ffff:0:0/96 rule: BlockList matches IPv4 lookups as mapped addresses, so that rule
// would block every IPv4 address. Mapped addresses are refused by isPublicAddress instead.
for (const [net, bits] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["100::", 64], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) blocked.addSubnet(net, bits, "ipv6");
export function isPublicAddress(address: string): boolean {
  const family = isIP(address); if (!family) return false;
  if (family === 6 && /^::ffff:/i.test(address)) return false;
  return !blocked.check(address, family === 4 ? "ipv4" : "ipv6");
}

type Lookup = typeof dnsLookup;
// Validated at connect time, so a name cannot pass a check and then rebind to a private IP.
const publicLookup: Lookup = ((hostname: string, options: object, callback: (e: NodeJS.ErrnoException | null, a: string | LookupAddress[], f?: number) => void) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, []);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some(a => !isPublicAddress(a.address))) return callback(Object.assign(new Error("Address is not public"), { code: "EPRIVATE" }), []);
    if ((options as { all?: boolean }).all) callback(null, list); else callback(null, list[0].address, list[0].family);
  });
}) as Lookup;

export type EmbedCheck =
  | { outcome: "embeddable"; finalUrl: string; status: number }
  | { outcome: "refused"; finalUrl: string; status: number; blockedBy: "frame-ancestors" | "x-frame-options" }
  | { outcome: "error"; finalUrl?: string; status?: number; problem: "not-public" | "unreachable" | "http-error" | "too-many-redirects" | "invalid-url" | "own-site" };

type Head = { status: number; location?: string; xFrameOptions?: string; contentSecurityPolicy?: string };
function head(url: URL, timeoutMs: number): Promise<Head> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: "GET", lookup: publicLookup, timeout: timeoutMs, headers: { "User-Agent": "ImmXrsive-EmbedCheck/1.0", Accept: "text/html,*/*;q=0.5" } }, res => {
      const value = (h: string | string[] | undefined) => Array.isArray(h) ? h.join(", ") : h;
      resolve({ status: res.statusCode ?? 0, location: value(res.headers.location), xFrameOptions: value(res.headers["x-frame-options"]), contentSecurityPolicy: value(res.headers["content-security-policy"]) });
      res.destroy(); req.destroy();
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", reject); req.end();
  });
}

export async function checkEmbed(value: string, applicationOrigin: string, options: { timeoutMs?: number; fetchHead?: (url: URL) => Promise<Head> } = {}): Promise<EmbedCheck> {
  const fetchHead = options.fetchHead ?? (url => head(url, options.timeoutMs ?? 6000));
  if (!/^https:\/\//i.test(value)) return { outcome: "error", problem: "invalid-url" };
  let url: URL;
  for (let hop = 0; hop <= 3; hop++) {
    if (!mayEmbedDemo(value, applicationOrigin)) return { outcome: "error", problem: isApplicationOrigin(value, applicationOrigin) ? "own-site" : "not-public", finalUrl: value };
    url = new URL(value);
    let response: Head;
    try { response = await fetchHead(url); }
    catch (e) { return { outcome: "error", problem: (e as { code?: string }).code === "EPRIVATE" ? "not-public" : "unreachable", finalUrl: url.href }; }
    if (response.status >= 300 && response.status < 400 && response.location) {
      try { value = new URL(response.location, url).href; } catch { return { outcome: "error", problem: "invalid-url", finalUrl: url.href }; }
      continue;
    }
    if (response.status >= 400 || response.status < 200) return { outcome: "error", problem: "http-error", status: response.status, finalUrl: url.href };
    const verdict = framingVerdict(response, applicationOrigin);
    return verdict.allowed ? { outcome: "embeddable", finalUrl: url.href, status: response.status } : { outcome: "refused", finalUrl: url.href, status: response.status, blockedBy: verdict.blockedBy! };
  }
  return { outcome: "error", problem: "too-many-redirects" };
}
