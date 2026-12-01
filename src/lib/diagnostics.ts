import { randomUUID } from "node:crypto";
import { desc, lt, sql } from "drizzle-orm";
import { getRuntimeDatabase } from "@/db/runtime";
import { operationalDiagnostics } from "@/db/schema";
import type { Database } from "@/db/client";

const retentionCutoff = sql`now() - interval '30 days'`;
const messages = {
  unexpected: "An unexpected server error interrupted the request.",
  githubUnavailable: "GitHub could not provide public repository metadata.",
  githubRateLimit: "GitHub rate-limited the metadata request.",
  githubTimeout: "The GitHub metadata request timed out.",
  emailUnavailable: "Verification email delivery is unavailable.",
  companyUnavailable: "Company-site import could not produce a draft.",
  embedRefused: "The demo host refused framing.",
  embedUnreachable: "The demo host could not be reached.",
  embedHttpError: "The demo host returned an unsuccessful status.",
  embedRejected: "The submitted address did not qualify for a public embed check.",
  embedRedirects: "The demo check exceeded its redirect limit.",
} as const;

const errorClasses = new Set([
  "Error", "TypeError", "RangeError", "SyntaxError", "AbortError", "TimeoutError",
  "PostgresError", "DrizzleQueryError", "ProjectError", "GitHubImportError", "AffiliationVerificationError",
]);

export async function recordApiFailure(
  route: string,
  error: unknown,
  integration: "api" | "github" | "email-verification" | "company-site" | "demo-embed" = "api",
  reason: keyof typeof messages = "unexpected",
) {
  // Call sites pass route templates. Never read URL parameters, headers, stacks,
  // provider messages or causes. Credentials need not have a recognizable format.
  const name = error instanceof Error ? error.name : "";
  const entry = {
    createdAt: new Date(),
    requestId: randomUUID(),
    route,
    integration,
    errorClass: errorClasses.has(name) ? name : error == null && reason !== "unexpected" ? "IntegrationFailure" : "UnknownError",
    message: messages[reason],
  };
  console.error("Operational diagnostic", JSON.stringify(entry));
  try {
    const db = getRuntimeDatabase();
    await db.transaction(async tx => {
      await tx.delete(operationalDiagnostics).where(lt(operationalDiagnostics.createdAt, retentionCutoff));
      await tx.insert(operationalDiagnostics).values(entry);
    });
  } catch {
    // The sanitized server log remains available during a database outage.
  }
  return entry.requestId;
}

export async function recentDiagnostics(db: Database, actor: string) {
  const { lockStaff } = await import("@/admin/service");
  return db.transaction(async tx => {
    await lockStaff(tx, actor);
    await tx.delete(operationalDiagnostics).where(lt(operationalDiagnostics.createdAt, retentionCutoff));
    return tx.select().from(operationalDiagnostics).orderBy(desc(operationalDiagnostics.createdAt)).limit(100);
  });
}

export async function recordGitHubFailure(route: string, error: Error & { code: string }) {
  if (error.code === "INVALID_REPOSITORY") return;
  return recordApiFailure(route, error, "github",
    error.code === "GITHUB_TIMEOUT" ? "githubTimeout"
      : error.code === "GITHUB_RATE_LIMIT" ? "githubRateLimit" : "githubUnavailable");
}

export async function reportApiResponse(
  route: string,
  error: unknown,
  response: Response,
  integration?: Parameters<typeof recordApiFailure>[2],
) {
  if (response.status >= 500) response.headers.set("X-Request-Id", await recordApiFailure(route, error, integration));
  return response;
}
