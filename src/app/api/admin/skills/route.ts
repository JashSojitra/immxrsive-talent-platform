import { handleAdmin } from "@/admin/http";
export const GET = (request: Request) => handleAdmin(request, "skills");
export const POST = (request: Request) => handleAdmin(request, "skills");
