import { embedHandlers } from "@/projects/embed-http";
export async function POST(request: Request) { return embedHandlers.check(request); }
