import { z } from "zod";
import { apiAuth } from "@/lib/api/auth";
import { ok, readBody, withApi } from "@/lib/api/errors";
import { saveWebhookIntegration } from "@/lib/integrations/store";
import { AUTOMATION_EVENTS } from "@/lib/intel/types";
import { ADMINS } from "@/lib/roles";

const Input = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80).default("n8n"),
  url: z.string().trim().url().max(500),
  events: z.array(z.enum(AUTOMATION_EVENTS)).min(1, "Choose at least one event"),
  mapping: z.record(z.string().max(80), z.string().max(200)).nullable().optional(),
  active: z.boolean().default(true),
  rotateSecret: z.boolean().optional(),
});

/**
 * POST /api/v1/integrations/n8n/configure — create or update an n8n (webhook) integration. The signing secret
 * is returned ONLY when it is newly created or rotated; store it in n8n, it is never shown again.
 */
export const POST = withApi(async (req) => {
  const ctx = await apiAuth(req, { roles: ADMINS, feature: "integrations" });
  const input = Input.parse(await readBody(req));
  const r = await saveWebhookIntegration({ id: ctx.orgId, db: ctx.db }, { ...input, mapping: input.mapping ?? null });
  return ok({ data: r }, input.id ? 200 : 201);
});
