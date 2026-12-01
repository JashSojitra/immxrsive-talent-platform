import { handleClaim } from "@/claims/http";

export async function POST(request: Request) {
  return handleClaim(request, "student");
}
