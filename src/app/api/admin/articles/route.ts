import { articleMutation, articleProfileSearch } from "@/updates/http";
export const POST = (request: Request) => articleMutation(request);
export const GET = (request: Request) => articleProfileSearch(request);
