import { getRuntimeDatabase } from "@/db/runtime";
import { worldStories } from "@/updates/world";

export const dynamic = "force-dynamic";

export async function GET() {
  // Read published article visibility on every load, including after an unpublish.
  return Response.json(await worldStories(getRuntimeDatabase()), {
    headers: { "Cache-Control": "no-store" },
  });
}
