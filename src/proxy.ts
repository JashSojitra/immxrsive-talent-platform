import { NextResponse, type NextRequest } from "next/server";
import { canLaunchCleanup } from "@/admin/launch-cleanup-policy";
import { getAuthenticatedRequestUser } from "@/auth/server";
import { studioRoles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { publicRecordRedirect } from "@/db/queries/merged-record";
import { getRuntimeDatabase } from "@/db/runtime";

export async function proxy(request: NextRequest) {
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
  const [, directory, segment] = request.nextUrl.pathname.split("/");
  if (!segment) return NextResponse.next();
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

export const config = { matcher: ["/students/:id", "/partners/:id", "/admin/launch-cleanup"] };
