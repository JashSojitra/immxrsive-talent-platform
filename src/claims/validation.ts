import { z } from "zod";

const studentId = z.string().min(1).max(128);
const accountId = z.string().trim().min(1).max(256);
const reason = z.string().trim().min(1).max(2000);
const decision = { claimId: z.uuid(), reason };

export const studentClaimSchema = z.strictObject({ studentId });

export const staffClaimSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve"), ...decision }),
  z.strictObject({ action: z.literal("reject"), ...decision }),
  z.strictObject({ action: z.literal("reassign"), studentId, expectedOwnerUserId: accountId, targetUserId: accountId, reason }),
]);

export type StaffClaimCommand = z.infer<typeof staffClaimSchema>;
