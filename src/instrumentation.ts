import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || context.routeType !== "route") return;
  if (!/^\/(?:app\/)?api\//.test(context.routePath)) return;
  const { recordApiFailure } = await import("./lib/diagnostics");
  await recordApiFailure(context.routePath, error);
};
