import { handleAdmin } from "@/admin/http";
export const GET = (request: Request) => handleAdmin(request, "people");
