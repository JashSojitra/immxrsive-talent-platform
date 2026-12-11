import { sql } from "drizzle-orm";
import { getRuntimeDatabase } from "@/db/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness and database check for any host (load balancers, container health checks, uptime monitors). */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await getRuntimeDatabase().execute(sql`select 1`);
    return Response.json({ ok: true, database: "ok" }, { headers });
  } catch {
    return Response.json({ ok: false, database: "unreachable" }, { status: 503, headers });
  }
}
