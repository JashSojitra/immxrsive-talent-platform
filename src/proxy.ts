import { NextResponse, type NextRequest } from "next/server";
import { canLaunchCleanup } from "@/admin/launch-cleanup-policy";
import { getAuthenticatedRequestUser } from "@/auth/server";
import { studioRoles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { publicRecordRedirect } from "@/db/queries/merged-record";
import { getRuntimeDatabase } from "@/db/runtime";
import { canonicalRedirect } from "@/lib/canonical-host";

export async function proxy(request: NextRequest) {
  // An old address (LEGACY_HOST) forwards visitors to the platform's home (SITE_URL), when both are set.
  const canonical = canonicalRedirect({
    method: request.method, host: request.headers.get("host") ?? request.nextUrl.host,
    pathname: request.nextUrl.pathname, search: request.nextUrl.search,
    fromHub: request.headers.has("x-ncoe-hub"), siteUrl: process.env.SITE_URL, legacyHost: process.env.LEGACY_HOST,
  });
  if (canonical) return NextResponse.redirect(canonical, 308);
  // Gate before the admin loading boundary can stream a successful status.
  if (request.nextUrl.pathname === "/admin/launch-cleanup") {
    const user = await getAuthenticatedRequestUser(request);
    const [grant] = user ? await getRuntimeDatabase().select({ role: studioRoles.role })
      .from(studioRoles).where(eq(studioRoles.userId, user.id)) : [];
    return canLaunchCleanup(grant?.role ?? null) ? NextResponse.next() : new NextResponse(
      "Launch cleanup requires platform super administrator access.",
      { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } },
    );
  }
  const [, directory, segment, extra] = request.nextUrl.pathname.split("/");
  if ((directory !== "students" && directory !== "partners") || !segment || extra !== undefined) return NextResponse.next();
  let id: string;
  try {
    id = decodeURIComponent(segment);
  } catch {
    return NextResponse.next();
  }
  if (!id || id.includes("/") || id.includes("\0")) return NextResponse.next();

  const target = await publicRecordRedirect(getRuntimeDatabase(), directory === "students" ? "students" : "companies", id);
  if (!target || target === id) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/${directory}/${encodeURIComponent(target)}`;
  return NextResponse.redirect(url, 308);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
