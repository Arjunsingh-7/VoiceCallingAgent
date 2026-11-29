import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { PlanRequiredError } from "../billing/entitlement";
import { ExportError } from "../exports/jobs";
import { IntegrationError } from "../integrations/store";

/**
 * Consistent REST errors: `{ "error": { "code", "message", "details"? } }`. Internal error details are
 * logged on the server only, never sent to the client.
 */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}

export const apiError = (status: number, code: string, message: string, details?: unknown) =>
  NextResponse.json({ error: { code, message, ...(details === undefined ? {} : { details }) } }, { status, headers: { "Cache-Control": "no-store" } });

export const notFound = (what = "Resource") => new ApiError(404, "not_found", `${what} not found.`);
export const forbidden = (message = "You do not have permission for this.") => new ApiError(403, "forbidden", message);
export const badRequest = (message: string, details?: unknown) => new ApiError(400, "bad_request", message, details);

/** Turn any thrown value into the API's error response. */
export function toErrorResponse(e: unknown) {
  if (e instanceof ApiError) return apiError(e.status, e.code, e.message, e.details);
  if (e instanceof ZodError) {
    return apiError(422, "validation_failed", "Some fields are invalid.", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  if (e instanceof PlanRequiredError) return apiError(402, "plan_required", e.message);
  if (e instanceof ExportError) return apiError(422, "export_rejected", e.message);
  if (e instanceof IntegrationError) return apiError(422, "integration_error", e.message);
  const prismaCode = (e as { code?: string } | null)?.code;
  if (prismaCode === "P2025") return apiError(404, "not_found", "Resource not found.");
  if (prismaCode === "P2002") return apiError(409, "conflict", "A record with these values already exists.");
  console.error("[api]", e instanceof Error ? e.message : e);
  return apiError(500, "internal_error", "Something went wrong. Please try again.");
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wrap a route handler so every error becomes a consistent JSON error response. */
export function withApi<C>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      return toErrorResponse(e);
    }
  };
}

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Parse a JSON body (max 200 KB). */
export async function readBody(req: Request, max = 200_000): Promise<unknown> {
  const raw = await req.text();
  if (raw.length > max) throw new ApiError(413, "too_large", "Request body is too large.");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, "bad_json", "Request body is not valid JSON.");
  }
}
