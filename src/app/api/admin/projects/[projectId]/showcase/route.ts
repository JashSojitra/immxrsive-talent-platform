import { handleAdmin } from "@/admin/http";

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  return handleAdmin(request, "showcase", (await params).projectId);
}
