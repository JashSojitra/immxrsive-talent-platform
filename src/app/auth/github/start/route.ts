import { getAuth, isGitHubAuthConfigured } from "@/auth/auth";
import { startGitHubSignIn } from "@/auth/github-start";

export async function GET(request: Request) {
  // The configured public origin is the trust boundary, never the request's Host header.
  const origin = new URL(process.env.BETTER_AUTH_URL ?? request.url).origin;
  return startGitHubSignIn(request, { configured: isGitHubAuthConfigured, handler: () => getAuth().handler, origin });
}
