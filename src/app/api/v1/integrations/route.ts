import { apiAuth } from "@/lib/api/auth";
import { ok, withApi } from "@/lib/api/errors";
import { googleOAuthConfigured, googleServiceAccountEmail } from "@/lib/integrations/google-sheets";
import { listIntegrations } from "@/lib/integrations/store";
import { MANAGERS } from "@/lib/roles";

/** GET /api/v1/integrations — n8n / webhook and Google Sheets connections (secrets are masked, never returned). */
export const GET = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: MANAGERS, feature: "integrations" });
  return ok({
    data: await listIntegrations(ctx.db),
    google: { serviceAccountEmail: googleServiceAccountEmail(), oauthAvailable: googleOAuthConfigured() },
  });
});
