import { requireAuthenticatedRequestUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { readBody, errorResponse } from "@/projects/http";
import { z } from "zod";
import { saveArticle, respondToStory, staffStoryProfiles } from "./service";
export const privateHeaders = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export const applicationOrigin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined;
export async function articleMutation(request: Request, student = false) {
  try {
    const actor = await requireAuthenticatedRequestUser(request);
    const body = await readBody(request, applicationOrigin);
    const result = await (student ? respondToStory : saveArticle)(getRuntimeDatabase(), actor.id, body);
    return Response.json(result, { headers: privateHeaders });
  } catch (error) { return privateError(error); }
}

function privateError(error: unknown) {
  const response = errorResponse(error);
  Object.entries(privateHeaders).forEach(([key, value]) => response.headers.set(key, value));
  return response;
}

export async function articleProfileSearch(request: Request) {
  try {
    const actor = await requireAuthenticatedRequestUser(request);
    const name = z.string().trim().min(1).max(120).parse(new URL(request.url).searchParams.get("studentName"));
    const profiles = await staffStoryProfiles(getRuntimeDatabase(), actor.id, { name });
    return Response.json(profiles, { headers: privateHeaders });
  } catch (error) { return privateError(error); }
}
