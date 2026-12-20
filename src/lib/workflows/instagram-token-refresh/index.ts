import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { refreshInstagramToken } from "@/lib/instagram.server";

export const instagramTokenRefresh = createWorkflow({
  id: "instagram-token-refresh",
  version: "v1",
  description:
    "Checks every week when the Instagram access key expires and renews it only when that date is near.",
}).handler(async (ctx) => {
  return await ctx.step("refresh-token", () => refreshInstagramToken(), {
    retry: { maxAttempts: 3, backoff: "exponential", baseMs: 5000 },
    meta: {
      title: "Check Instagram access",
      description:
        "Checks the token expiry with Meta, renews it only when it is close to expiry, and stores the refreshed token privately.",
    },
  });
});
