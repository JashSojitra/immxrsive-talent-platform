import { requireVerifiedRequestStudent } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import { changeOwnedLifecycle, ownerLifecycleSchema } from "@/profile/lifecycle";
import { errorResponse, readBody } from "@/projects/http";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedRequestStudent(request);
    const origin = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : undefined;
    const command = ownerLifecycleSchema.parse(await readBody(request, origin));
    await changeOwnedLifecycle(getRuntimeDatabase(), user.id, command);
    return Response.json({ saved: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
