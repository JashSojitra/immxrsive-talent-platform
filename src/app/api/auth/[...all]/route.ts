import type { NextRequest } from "next/server";

import { recordApiFailure } from "@/lib/diagnostics";
import { getAuth, isGitHubAuthConfigured } from "@/auth/auth";

async function handleAuthRequest(request: NextRequest) {
  if (!isGitHubAuthConfigured) {
    return Response.json(
      { error: { code: "AUTH_NOT_CONFIGURED", message: "Authentication is unavailable." } },
      { status: 503 },
    );
  }

  const response = await getAuth().handler(request);
  if (response.status >= 500) await recordApiFailure("/api/auth/[...all]", null);
  return response;
}

export const GET = handleAuthRequest;
export const POST = handleAuthRequest;
