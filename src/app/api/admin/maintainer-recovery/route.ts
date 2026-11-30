import { maintainerRecoveryCommand, recoverMaintainer } from "@/admin/maintainer-recovery";
import { requireAuthenticatedRequestUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { errorResponse, readBody } from "@/projects/http";

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedRequestUser(request);
    const origin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined;
    const command = maintainerRecoveryCommand.parse(await readBody(request, origin));
    return Response.json(await recoverMaintainer(getRuntimeDatabase(), user.id, command), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
