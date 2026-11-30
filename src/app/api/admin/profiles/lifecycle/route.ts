import { requireAuthenticatedRequestUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { changeStaffLifecycle, staffLifecycleSchema } from "@/profile/lifecycle";
import { errorResponse, readBody } from "@/projects/http";

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedRequestUser(request);
    const origin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined;
    const command = staffLifecycleSchema.parse(await readBody(request, origin));
    await changeStaffLifecycle(getRuntimeDatabase(), user.id, command);
    return Response.json({ saved: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
