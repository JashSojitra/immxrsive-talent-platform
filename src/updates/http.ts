import { recordApiFailure } from "@/lib/diagnostics";
import { requireAuthenticatedRequestUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { readBody, errorResponse } from "@/projects/http";
import { saveArticle, respondToStory } from "./service";
export const privateHeaders = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export const applicationOrigin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined;
export async function articleMutation(request: Request, student = false) {
  try {
    const actor = await requireAuthenticatedRequestUser(request);
    const body = await readBody(request, applicationOrigin);
    const result = await (student ? respondToStory : saveArticle)(getRuntimeDatabase(), actor.id, body);
    return Response.json(result, { headers: privateHeaders });
  } catch (error) {
    const response = errorResponse(error);
    if (response.status >= 500) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (!student && cause && typeof cause === "object" && "code" in cause &&
          cause.code === "23505" && "constraint_name" in cause && cause.constraint_name === "articles_slug_unique") {
        return Response.json({ error: { message: "This slug is already in use. Choose a different slug and try again." } }, { status: 409, headers: privateHeaders });
      }
      await recordApiFailure(student ? "/api/student/stories" : "/api/admin/articles", error);
      if (!student) return Response.json({ error: { message: "The post could not be saved. Your edits are still here. Try again." } }, { status: 500, headers: privateHeaders });
    }
    Object.entries(privateHeaders).forEach(([key, value]) => response.headers.set(key, value));
    return response;
  }
}
