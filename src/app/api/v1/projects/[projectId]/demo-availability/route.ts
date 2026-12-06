import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireAuthenticatedRequestUser } from "@/auth/server";
import { canManage } from "@/admin/policy";
import { getRuntimeDatabase } from "@/db/runtime";
import { projectAssets, projectDemoSettings, projects, studentAffiliations, studioRoles } from "@/db/schema";
import { publicContactSafeUrl } from "@/lib/public-contact";
import { reportApiResponse } from "@/lib/diagnostics";
import { DEMO_AVAILABILITIES } from "@/projects/demo-availability";
import { currentDemoUrl } from "@/projects/demo-trust";
import { safeEvidenceUrl } from "@/projects/evidence-url";
import { errorResponse, readBody } from "@/projects/http";
import { ProjectError } from "@/projects/service";

const commandSchema = z.object({
  availability: z.enum(DEMO_AVAILABILITIES),
  replacementUrl: z.string().trim().max(2048).nullable().default(null),
}).strict().superRefine(({ availability, replacementUrl }, ctx) => {
  if (replacementUrl !== null && (availability !== "replaced" || !replacementUrl.startsWith("https://")
    || !safeEvidenceUrl(replacementUrl) || !publicContactSafeUrl(replacementUrl))) {
    ctx.addIssue({ code: "custom", path: ["replacementUrl"], message: "Enter a public HTTPS replacement URL without contact details." });
  }
});

export async function PATCH(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const route = "/api/v1/projects/[projectId]/demo-availability";
  try {
    const actor = await requireAuthenticatedRequestUser(request);
    const { projectId } = await params;
    const origin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined;
    const command = commandSchema.parse(await readBody(request, origin));
    const result = await getRuntimeDatabase().transaction(async tx => {
      const [project] = await tx.select().from(projects).where(and(eq(projects.id, projectId), isNull(projects.deletedAt))).for("update");
      const [staff] = await tx.select({ role: studioRoles.role }).from(studioRoles)
        .where(eq(studioRoles.userId, actor.id)).for("share");
      if (!(staff && canManage(staff.role as Parameters<typeof canManage>[0]))) {
        const [verified] = await tx.select({ id: studentAffiliations.userId }).from(studentAffiliations)
          .where(and(eq(studentAffiliations.userId, actor.id), eq(studentAffiliations.status, "verified"))).for("share");
        if (!verified || project?.maintainerUserId !== actor.id || project.managementMode !== "STUDENT_MANAGED") {
          throw new ProjectError("FORBIDDEN", 403, "Only the project maintainer or an administrator can change demo availability.");
        }
      }
      if (!project) throw new ProjectError("NOT_FOUND", 404, "Project unavailable.");
      const replacementUrl = command.replacementUrl && safeEvidenceUrl(command.replacementUrl);
      const current = replacementUrl ? await currentDemoUrl(tx, projectId) : null;
      const legacyAssets = replacementUrl ? await tx.select({ url: projectAssets.url }).from(projectAssets)
        .where(and(eq(projectAssets.projectId, projectId), eq(projectAssets.assetType, "playable"))) : [];
      if (replacementUrl && [current, ...legacyAssets.map(asset => asset.url)].some(url => url && safeEvidenceUrl(url) === replacementUrl)) {
        throw new ProjectError("INVALID_REPLACEMENT", 422, "Enter a replacement URL that differs from the current build.");
      }
      const settings = { availability: command.availability, replacementUrl };
      await tx.insert(projectDemoSettings).values({ projectId, ...settings })
        .onConflictDoUpdate({ target: projectDemoSettings.projectId, set: settings });
      return settings;
    });
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return reportApiResponse(route, error, response);
  }
}
