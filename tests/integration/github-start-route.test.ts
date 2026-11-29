import "./setup";

import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createDatabase } from "@/db/client";
import { authVerifications } from "@/db/schema";

vi.mock("server-only", () => ({}));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const suite = testDatabaseUrl ? describe : describe.skip;

suite("GET /auth/github/start with the real Better Auth instance", () => {
  const connection = testDatabaseUrl ? createDatabase(testDatabaseUrl) : undefined;
  beforeAll(async () => {
    await migrate(connection!.db, { migrationsFolder: "drizzle" });
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.BETTER_AUTH_SECRET = "github-start-route-test-secret-at-least-thirty-two";
    process.env.GITHUB_CLIENT_ID = "public-test-client-id";
    process.env.GITHUB_CLIENT_SECRET = "server-only-test-client-secret";
  });
  afterAll(() => connection?.client.end());

  test("returns 302 to github.com with the state cookie, PKCE challenge and intended scope only", async () => {
    const { GET } = await import("@/app/auth/github/start/route");
    const response = await GET(new Request("http://localhost:3000/auth/github/start?callbackURL=%2Fstudent%2Fdashboard&errorCallbackURL=%2Fstudent%2Fsign-in%3Ferror%3Doauth", { headers: { "sec-fetch-site": "same-origin" } }));
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://github.com");
    expect(location.pathname).toBe("/login/oauth/authorize");
    expect(location.searchParams.get("client_id")).toBe("public-test-client-id");
    expect(location.searchParams.get("scope")).toBe("user:email");
    expect(location.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/callback/github");
    const state = location.searchParams.get("state");
    expect(state).toBeTruthy();
    const cookies = response.headers.getSetCookie();
    expect(cookies.some(c => /^immxrsive\.state=/.test(c) && /HttpOnly/i.test(c))).toBe(true);
    expect(response.headers.get("location")).not.toContain("server-only-test-client-secret");
    // State and PKCE are persisted server-side by Better Auth (storeStateStrategy: "database").
    const [row] = await connection!.db.select().from(authVerifications).where(eq(authVerifications.identifier, `auth-state:${state}`));
    expect(row).toBeTruthy();
    expect(row.value).toContain("codeVerifier");
    expect(row.value).toContain("/student/dashboard");
  });

  test("rejects an external callback before starting sign-in", async () => {
    const { GET } = await import("@/app/auth/github/start/route");
    const response = await GET(new Request("http://localhost:3000/auth/github/start?callbackURL=https%3A%2F%2Fevil.example%2F"));
    expect(response.status).toBe(400);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
