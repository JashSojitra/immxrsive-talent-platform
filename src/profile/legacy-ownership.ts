import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { authUsers, legacyStudentImport, students } from "@/db/schema";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function lockProfileAccount(tx: Tx, userId: string) {
  await tx.select({ id: authUsers.id }).from(authUsers)
    .where(eq(authUsers.id, userId)).for("no key update");
}

export async function getOwnedLegacyProfile(db: Database | Tx, userId: string) {
  const [profile] = await db.select({ id: students.id, name: students.name, publicationStatus: students.profileStatus,
    retiredAt: students.retiredAt, availabilityState: students.availabilityState,
    availabilityLastConfirmed: students.availabilityLastConfirmed })
    .from(legacyStudentImport).innerJoin(students, eq(students.id, legacyStudentImport.studentId))
    .where(eq(legacyStudentImport.ownerUserId, userId));
  return profile ?? null;
}
