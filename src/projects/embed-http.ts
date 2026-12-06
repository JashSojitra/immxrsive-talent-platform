import { recordApiFailure } from "@/lib/diagnostics";
import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireAuthenticatedRequestUser } from "@/auth/server";
import type { Database } from "@/db/client";
import { getRuntimeDatabase } from "@/db/runtime";
import { projects, studentAffiliations, studioRoles } from "@/db/schema";
import { lockStaff } from "@/admin/service";
import { applicationOrigin, isDemoTrusted, setDemoTrust } from "./demo-trust";
import { checkEmbed, type EmbedCheck } from "./embed-check";
import { demoTier } from "./evidence-url";
import { errorResponse, readBody } from "./http";
import { ProjectError } from "./service";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const checkSchema = z.object({ url: z.string().trim().min(1).max(2048), projectId: z.string().min(1).max(80).optional() }).strict();

// Each check makes one outbound request; a small per-account budget keeps it from being a proxy.
const WINDOW_MS = 5 * 60_000; const LIMIT = 20; const recent = new Map<string, number[]>();
function withinBudget(userId: string, now = Date.now()) {
  const kept = (recent.get(userId) ?? []).filter(t => now - t < WINDOW_MS);
  if (kept.length >= LIMIT) { recent.set(userId, kept); return false; }
  kept.push(now); recent.set(userId, kept); return true;
}

type Deps = { authorize: (r: Request) => Promise<{ id: string }>; database: () => Database; origin?: string; check?: (url: string, origin: string) => Promise<EmbedCheck> };

export function createEmbedHandlers(deps: Deps) {
  const origin = (request: Request) => deps.origin ?? applicationOrigin(new URL(request.url).origin)!;
  async function check(request: Request) {
    try {
      const actor = (await deps.authorize(request)).id; const db = deps.database();
      const body = checkSchema.parse(await readBody(request, deps.origin));
      const [staff] = await db.select({ role: studioRoles.role }).from(studioRoles).where(eq(studioRoles.userId, actor)).limit(1);
      const [student] = staff ? [] : await db.select({ id: studentAffiliations.userId }).from(studentAffiliations).where(and(eq(studentAffiliations.userId, actor), eq(studentAffiliations.status, "verified"))).limit(1);
      if (!staff && !student) throw new ProjectError("FORBIDDEN", 403, "Verify your student account before testing demos.");
      if (!withinBudget(actor)) throw new ProjectError("RATE_LIMITED", 429, "You have tested a lot of links in a short time. Wait a few minutes and try again.");
      // Only someone who can edit the project learns whether it has the full player.
      let trusted = false;
      if (body.projectId) {
        const [p] = await db.select({ origin: projects.origin, maintainer: projects.maintainerUserId }).from(projects).where(and(eq(projects.id, body.projectId), isNull(projects.deletedAt))).limit(1);
        if (p && (staff || p.origin === "student" && p.maintainer === actor)) trusted = await isDemoTrusted(db, body.projectId, body.url);
      }
      const appOrigin = origin(request);
      const result = await (deps.check ?? checkEmbed)(body.url, appOrigin);
      const reason = result.outcome === "refused" ? "embedRefused"
        : result.outcome !== "error" ? null
        : result.problem === "unreachable" ? "embedUnreachable"
        : result.problem === "http-error" ? "embedHttpError"
        : result.problem === "too-many-redirects" ? "embedRedirects" : "embedRejected";
      if (reason) await recordApiFailure("/api/v1/embed-check", null, "demo-embed", reason);
      return Response.json({ ...result, tier: demoTier(body.url, trusted, appOrigin) }, { headers });
    } catch (error) { const response = errorResponse(error); if (response.status >= 500) await recordApiFailure("/api/v1/embed-check", error, "demo-embed"); for (const [k, v] of Object.entries(headers)) response.headers.set(k, v); return response; }
  }
  async function trust(request: Request) {
    try {
      const actor = (await deps.authorize(request)).id;
      const result = await setDemoTrust(deps.database(), actor, await readBody(request, deps.origin), origin(request), lockStaff);
      return Response.json(result, { headers });
    } catch (error) { const response = errorResponse(error); if (response.status >= 500) await recordApiFailure("/api/admin/demo-trust", error, "demo-embed"); for (const [k, v] of Object.entries(headers)) response.headers.set(k, v); return response; }
  }
  return { check, trust };
}

export const embedHandlers = createEmbedHandlers({
  authorize: requireAuthenticatedRequestUser, database: getRuntimeDatabase,
  origin: process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined,
});
