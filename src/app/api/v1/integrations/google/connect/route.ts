import { z } from "zod";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, ok, readBody, withApi } from "@/lib/api/errors";
import { googleOAuthConfigured, googleServiceAccountEmail, parseSpreadsheetId } from "@/lib/integrations/google-sheets";
import { listWorksheets } from "@/lib/integrations/store";
import { ADMINS } from "@/lib/roles";

const Input = z.object({
  auth: z.enum(["service_account", "oauth"]).default("service_account"),
  spreadsheet: z.string().trim().max(300).optional(),
  integrationId: z.string().uuid().optional(),
});

/**
 * POST /api/v1/integrations/google/connect
 * - auth "oauth": returns the URL that starts "Connect with Google" (the browser must open it while signed in).
 * - auth "service_account": checks the sheet is shared with the MultiVoice service account and returns its worksheets.
 */
export const POST = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: ADMINS, feature: "integrations" });
  const input = Input.parse(await readBody(req));
  if (input.auth === "oauth") {
    if (!googleOAuthConfigured()) throw new ApiError(409, "not_configured", "Google sign-in is not set up on this server. Use the service-account method.");
    const qs = new URLSearchParams(input.integrationId ? { integration: input.integrationId } : {});
    return ok({ data: { url: `/api/integrations/google/oauth/start${qs.size ? `?${qs}` : ""}` } });
  }
  if (!googleServiceAccountEmail()) throw new ApiError(409, "not_configured", "The Google service account is not set up on this server.");
  const spreadsheetId = parseSpreadsheetId(input.spreadsheet ?? "");
  if (!spreadsheetId) throw new ApiError(422, "validation_failed", "Paste the Google Sheet URL or ID.");
  const worksheets = await listWorksheets({ id: ctx.orgId, db: ctx.db }, { integrationId: input.integrationId, spreadsheetId, auth: "service_account" });
  return ok({ data: { spreadsheetId, worksheets, shareWith: googleServiceAccountEmail() } });
});
