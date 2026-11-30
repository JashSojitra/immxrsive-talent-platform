import "./setup";

import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import source from "../../data/fixtures/final/legacy_export.json";
import { AuthenticationRequiredError } from "@/auth/server";
import { createClaimHandler } from "@/claims/http";
import { listStaffClaims, listStudentClaims } from "@/claims/service";
import { createDatabase } from "@/db/client";
import { queryPublicStudentProfile } from "@/db/queries/student-profile";
import { adminEvents, authAccounts, authUsers, legacyIdentityMap, legacyStudentImport, partnerCollaborationProjects, profileClaims, projectContributors, studentAffiliations, studentProfiles, studioRoles } from "@/db/schema";
import { importLegacyExport } from "@/fixtures/legacy-import";
import { createPrivateStudentProfile } from "@/profile/service";
import { studentProfileDraftSchema } from "@/validation/student-profile";

vi.mock("server-only", () => ({}));

const { db, client } = createDatabase(process.env.TEST_DATABASE_URL!, 3);
const accounts = {
  exact: "exact-owner", other: "different-algoma", github: "github-lookalike", unverified: "unverified-fixture",
  admin: "claim-admin", curator: "claim-curator", replacement: "replacement-owner",
  existing: "private-profile-owner", rejected: "rejected-claimant",
} as const;
const studentIds = new Map<string, string>();

function studentId(legacyId: string) {
  const id = studentIds.get(legacyId);
  if (!id) throw new Error(`Missing fixture identity ${legacyId}`);
  return id;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await importLegacyExport(db, source);
  const mappings = await db.select().from(legacyIdentityMap).where(eq(legacyIdentityMap.entityType, "students"));
  for (const row of mappings) studentIds.set(row.legacyId, row.internalId);
  await db.insert(authUsers).values(Object.values(accounts).map(id => ({
    id, name: id === accounts.github ? "Maya Patel" : "Fixture Account",
    email: id === accounts.github ? source.students[2].email! : `${id}@example.test`,
  })));
  await db.insert(authAccounts).values({
    id: "github-lookalike-account", userId: accounts.github, providerId: "github", accountId: "maya-patel",
  });
  await db.insert(studentAffiliations).values([
    { userId: accounts.exact, institutionalEmail: "AVERY.CHEN@ALGOMA.EXAMPLE" },
    ...[accounts.other, accounts.github, accounts.replacement, accounts.existing, accounts.rejected]
      .map(userId => ({ userId, institutionalEmail: `${userId}@algoma.example` })),
  ].map(row => ({ ...row, verifiedAt: new Date("2026-11-01T00:00:00Z") })));
  await db.insert(studioRoles).values([
    { userId: accounts.admin, role: "xr_admin" }, { userId: accounts.curator, role: "xr_curator" },
  ]);
  await db.insert(studentProfiles).values({ ownerUserId: accounts.existing });
});

afterAll(() => client.end());

function post(body: unknown, userId: string | null, scope: "student" | "staff" = "student") {
  const handler = createClaimHandler({
    database: () => db,
    authorize: async () => {
      if (!userId) throw new AuthenticationRequiredError();
      return { id: userId };
    },
  });
  const origin = "https://platform.example.test";
  const path = scope === "staff" ? "/api/admin/profile-claims" : "/api/v1/student/profile/claims";
  return handler(new Request(origin + path, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  }), scope);
}

async function claimResponse(id: string, user: string, status: "pending" | "approved") {
  const response = await post({ studentId: id }, user);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ status });
}

test("an exact verified email claims one stable profile, even when legacy marked it claimed", async () => {
  const id = studentId("LS01");
  const alternate = studentId("LS04");
  const candidates = await listStudentClaims(db, accounts.exact, "Avery Chen");
  expect(candidates.candidates).toEqual([{ id, name: "Avery Chen", matches: true }]);
  expect(JSON.stringify(candidates).toLowerCase()).not.toContain(source.students[0].email!);
  const before = await queryPublicStudentProfile(db, id);
  const contributors = await db.select().from(projectContributors).where(eq(projectContributors.studentId, id));
  const collaborations = await db.select().from(partnerCollaborationProjects);
  const attempts = await Promise.all([
    post({ studentId: id }, accounts.exact),
    post({ studentId: alternate }, accounts.exact),
  ]);
  expect(attempts.map(response => response.status).sort()).toEqual([200, 409]);
  const [owned] = await db.select().from(legacyStudentImport).where(eq(legacyStudentImport.ownerUserId, accounts.exact));
  expect([id, alternate]).toContain(owned.studentId);
  expect(await (await post({ studentId: owned.studentId }, accounts.other)).json())
    .toMatchObject({ error: { code: "ALREADY_CLAIMED" } });
  expect(await queryPublicStudentProfile(db, id)).toEqual(before);
  expect(await db.select().from(projectContributors).where(eq(projectContributors.studentId, id))).toEqual(contributors);
  expect(await db.select().from(partnerCollaborationProjects)).toEqual(collaborations);
  expect(await db.select().from(adminEvents).where(eq(adminEvents.actorUserId, accounts.exact)))
    .toEqual([expect.objectContaining({ action: "profile_claim_auto_approved" })]);
  await expect(createPrivateStudentProfile({
    db, ownerUserId: accounts.exact, draft: studentProfileDraftSchema.parse({
      headline: "", biography: "", publicLocation: "", skillIds: [], availability: [],
      linkedinUrl: "", githubUrl: "", externalLinks: [], revision: null,
    }),
  })).rejects.toMatchObject({ code: "PROFILE_EXISTS" });
});

test("a matching display name and similar GitHub name, or a different Algoma email, only starts review", async () => {
  const id = studentId("LS03");
  await claimResponse(id, accounts.github, "pending");
  await claimResponse(id, accounts.other, "pending");
  await claimResponse(id, accounts.other, "pending");
  const claims = await db.select().from(profileClaims).where(eq(profileClaims.studentId, id));
  expect(claims.map(claim => claim.status)).toEqual(["pending", "pending"]);
  const [profile] = await db.select().from(legacyStudentImport).where(eq(legacyStudentImport.studentId, id));
  expect(profile.ownerUserId).toBeNull();
});

test("unauthenticated, unverified, existing-profile and retired-profile attempts cannot claim", async () => {
  const id = studentId("LS05");
  expect((await post({ studentId: id }, null)).status).toBe(401);
  expect((await post({ studentId: id }, accounts.unverified)).status).toBe(403);
  expect((await post({ studentId: id }, accounts.existing)).status).toBe(409);
  expect((await post({ studentId: studentId("LS06") }, accounts.rejected)).status).toBe(404);
});

test("staff decisions require a reason and recover ownership only for eligible verified users", async () => {
  const id = studentId("LS02");
  await claimResponse(id, accounts.replacement, "pending");
  await claimResponse(id, accounts.rejected, "pending");
  const { pending } = await listStaffClaims(db, accounts.admin);
  const approval = pending.find(claim => claim.studentId === id && claim.claimantUserId === accounts.replacement)!;
  const rejection = pending.find(claim => claim.studentId === id && claim.claimantUserId === accounts.rejected)!;
  const approve = { action: "approve", claimId: approval.id, reason: "Verified against fixture records." };
  expect((await post(approve, accounts.curator, "staff")).status).toBe(403);
  expect((await post({ ...approve, reason: "  " }, accounts.admin, "staff")).status).toBe(422);
  expect(await (await post(approve, accounts.admin, "staff")).json()).toEqual({ status: "approved" });
  expect((await post(approve, accounts.admin, "staff")).status).toBe(409);
  const reject = { action: "reject", claimId: rejection.id, reason: "Conflicting fixture claim." };
  expect(await (await post(reject, accounts.admin, "staff")).json()).toEqual({ status: "rejected" });

  const reassign = { action: "reassign", studentId: id, expectedOwnerUserId: accounts.replacement,
    targetUserId: accounts.rejected, reason: "Corrected the fixture ownership record." };
  expect((await post({ ...reassign, targetUserId: accounts.unverified }, accounts.admin, "staff")).status).toBe(403);
  expect((await post({ ...reassign, targetUserId: accounts.existing }, accounts.admin, "staff")).status).toBe(409);
  expect(await (await post(reassign, accounts.admin, "staff")).json()).toEqual({ status: "reassigned" });
  expect((await post(reassign, accounts.admin, "staff")).status).toBe(409);
  const [profile] = await db.select().from(legacyStudentImport).where(eq(legacyStudentImport.studentId, id));
  expect(profile.ownerUserId).toBe(accounts.rejected);
  const events = await db.select().from(adminEvents).where(eq(adminEvents.actorUserId, accounts.admin));
  expect(events).toHaveLength(3);
  expect(events).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: "profile_claim_approved", note: approve.reason }),
    expect.objectContaining({ action: "profile_claim_rejected", note: reject.reason }),
    expect.objectContaining({ action: "profile_owner_reassigned", note: reassign.reason,
      snapshot: { studentId: id, previousOwnerUserId: accounts.replacement, ownerUserId: accounts.rejected } }),
  ]));
  expect(JSON.stringify(events)).not.toContain("daniel.kim@alumni.example");
});
