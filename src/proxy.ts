import { NextResponse, type NextRequest } from "next/server";
import { publicRecordRedirect } from "@/db/queries/merged-record";
import { getRuntimeDatabase } from "@/db/runtime";

export async function proxy(request: NextRequest) {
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

export const config = { matcher: ["/students/:id", "/partners/:id"] };
