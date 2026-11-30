import { recordApiFailure } from "@/lib/diagnostics";
import { requireAuthenticatedRequestUser } from "@/auth/server";
import { getRuntimeDatabase } from "@/db/runtime";
import {
  getConfiguredVerificationMailer,
  type VerificationMailer,
} from "@/email/affiliation-verification";
import { apiErrorResponse } from "@/lib/api-errors";
import { getAffiliationVerificationConfig } from "@/verification/config";
import { readVerificationJson, verificationErrorResponse } from "@/verification/http";
import { AffiliationVerificationError, requestAffiliationVerification } from "@/verification/service";
import { verificationRequestSchema } from "@/verification/validation";

type RequestDependencies = {
  authenticate: (request: Request) => Promise<{ id: string }>;
  database: typeof getRuntimeDatabase;
  mailer: () => VerificationMailer | null;
};

export function createVerificationRequestHandler(dependencies: RequestDependencies) {
  return async function POST(request: Request) {
    try {
      const user = await dependencies.authenticate(request);
      const body = await readVerificationJson(request);
      const validation = verificationRequestSchema.safeParse(body);
      if (!validation.success) {
        return apiErrorResponse(
          422,
          "VALIDATION_ERROR",
          "Enter a valid university email address.",
        );
      }
      const mailer = dependencies.mailer();
      if (!mailer) {
        const requestId = await recordApiFailure("/api/v1/student/verification/request", null, "email-verification", "emailUnavailable");
        const response = apiErrorResponse(
          503,
          "EMAIL_NOT_CONFIGURED",
          "Email delivery is not configured in this environment.",
        );
        response.headers.set("X-Request-Id", requestId);
        return response;
      }
      const result = await requestAffiliationVerification({
        db: dependencies.database(),
        userId: user.id,
        email: validation.data.email,
        mailer,
        config: getAffiliationVerificationConfig(),
      });
      return Response.json(result, {
        status: 202,
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      const response = verificationErrorResponse(error);
      const deliveryFailed = error instanceof AffiliationVerificationError && error.code === "EMAIL_DELIVERY_FAILED";
      if (deliveryFailed || response.status >= 500) {
        response.headers.set("X-Request-Id", await recordApiFailure("/api/v1/student/verification/request", error, "email-verification", deliveryFailed ? "emailUnavailable" : "unexpected"));
      }
      return response;
    }
  };
}

export const POST = createVerificationRequestHandler({
  authenticate: requireAuthenticatedRequestUser,
  database: getRuntimeDatabase,
  mailer: getConfiguredVerificationMailer,
});
