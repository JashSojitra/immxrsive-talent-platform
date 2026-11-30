import { requireAuthenticatedRequestUser } from "@/auth/server";
import type { Database } from "@/db/client";
import { getRuntimeDatabase } from "@/db/runtime";
import { errorResponse, readBody } from "@/projects/http";
import { requestProfileClaim, resolveProfileClaim } from "./service";
import { staffClaimSchema, studentClaimSchema } from "./validation";

export function createClaimHandler(deps: {
  authorize: (request: Request) => Promise<{ id: string }>;
  database: () => Database;
  origin?: string;
}) {
  return async (request: Request, scope: "student" | "staff") => {
    const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
    try {
      const user = await deps.authorize(request);
      const body = await readBody(request, deps.origin);
      const db = deps.database();
      const result = scope === "student"
        ? await requestProfileClaim(db, user.id, studentClaimSchema.parse(body).studentId)
        : await resolveProfileClaim(db, user.id, staffClaimSchema.parse(body));
      return Response.json(result, { headers });
    } catch (error) {
      const response = errorResponse(error);
      for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      return response;
    }
  };
}

export const handleClaim = createClaimHandler({
  authorize: requireAuthenticatedRequestUser,
  database: getRuntimeDatabase,
  origin: process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined,
});
