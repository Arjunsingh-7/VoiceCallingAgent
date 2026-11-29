import { describe, expect, it } from "vitest";
import { ZodError, z } from "zod";
import { ApiError, toErrorResponse, withApi } from "../src/lib/api/errors";
import { pageParams, paged } from "../src/lib/api/pagination";
import { hashToken, isWriteMethod, newApiToken, parseBearer, sameOrigin, scopeAllows } from "../src/lib/api/token";
import { openapi } from "../src/lib/api/openapi";
import { PlanRequiredError } from "../src/lib/billing/entitlement";

describe("API tokens", () => {
  it("creates mv_<prefix>_<secret> tokens, stores only a hash", () => {
    const t = newApiToken();
    expect(t.token).toMatch(/^mv_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
    expect(t.token.startsWith(`mv_${t.prefix}_`)).toBe(true);
    expect(t.hash).toBe(hashToken(t.token));
    expect(t.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(newApiToken().token).not.toBe(t.token);
  });
  it("parses only well-formed Bearer tokens", () => {
    const { token } = newApiToken();
    expect(parseBearer(`Bearer ${token}`)).toBe(token);
    expect(parseBearer(`bearer ${token}`)).toBe(token);
    expect(parseBearer("Bearer abc")).toBeNull();
    expect(parseBearer(`Basic ${token}`)).toBeNull();
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer("Bearer mv_short_x")).toBeNull();
  });
  it("read scope allows reads only; write allows everything", () => {
    expect(scopeAllows(["read"], false)).toBe(true);
    expect(scopeAllows(["read"], true)).toBe(false);
    expect(scopeAllows(["write"], true)).toBe(true);
    expect(scopeAllows(["write"], false)).toBe(true);
    expect(scopeAllows([], false)).toBe(false);
    expect(isWriteMethod("GET")).toBe(false);
    expect(isWriteMethod("patch")).toBe(true);
  });
  it("blocks cross-site browser writes", () => {
    expect(sameOrigin("https://app.example.com", "app.example.com")).toBe(true);
    expect(sameOrigin("https://evil.example", "app.example.com")).toBe(false);
    expect(sameOrigin(null, "app.example.com")).toBe(false);
    expect(sameOrigin("not a url", "app.example.com")).toBe(false);
  });
});

describe("API errors", () => {
  const body = async (r: Response) => (await r.json()) as { error: { code: string; message: string; details?: unknown } };
  it("maps known errors to consistent responses", async () => {
    const r1 = toErrorResponse(new ApiError(404, "not_found", "Questionnaire not found."));
    expect(r1.status).toBe(404);
    expect((await body(r1)).error.code).toBe("not_found");
    let zerr: ZodError | null = null;
    try {
      z.object({ name: z.string().min(2) }).parse({ name: "" });
    } catch (e) {
      zerr = e as ZodError;
    }
    const r2 = toErrorResponse(zerr);
    expect(r2.status).toBe(422);
    expect((await body(r2)).error.details).toEqual([{ path: "name", message: expect.any(String) }]);
    const r3 = toErrorResponse(new PlanRequiredError("Your 14-day free trial has ended."));
    expect(r3.status).toBe(402);
    expect((await body(r3)).error.code).toBe("plan_required");
  });
  it("hides internal errors", async () => {
    const r = toErrorResponse(new Error("connection string postgres://secret"));
    expect(r.status).toBe(500);
    const b = await body(r);
    expect(b.error.code).toBe("internal_error");
    expect(JSON.stringify(b)).not.toContain("secret");
  });
  it("withApi turns thrown errors into responses", async () => {
    const h = withApi(async () => {
      throw new ApiError(403, "forbidden", "No.");
    });
    const r = await h(new Request("http://x/api/v1/test"), {});
    expect(r.status).toBe(403);
  });
});

describe("pagination", () => {
  it("clamps page and pageSize", () => {
    expect(pageParams(new URL("http://x/?page=3&pageSize=10"))).toEqual({ page: 3, pageSize: 10, skip: 20, take: 10 });
    expect(pageParams(new URL("http://x/?page=-2&pageSize=999"))).toMatchObject({ page: 1, pageSize: 100 });
    expect(pageParams(new URL("http://x/?page=abc"))).toMatchObject({ page: 1, pageSize: 25 });
    expect(paged([1, 2], { page: 1, pageSize: 2, skip: 0, take: 2 }, 5)).toEqual({ data: [1, 2], page: 1, pageSize: 2, total: 5, pages: 3 });
  });
});

describe("OpenAPI", () => {
  it("documents every endpoint of the API plan", () => {
    const paths = Object.keys(openapi.paths);
    for (const p of [
      "/questionnaires", "/questionnaires/{id}", "/conversations", "/conversations/{id}", "/conversations/{id}/answers", "/conversations/{id}/verify",
      "/answers/{id}", "/exports", "/exports/{id}", "/exports/{id}/download", "/integrations", "/integrations/google/connect",
      "/integrations/n8n/configure", "/integrations/logs", "/conversation-intelligence/overview", "/conversation-intelligence/analytics",
    ]) expect(paths).toContain(p);
    expect(openapi.components.securitySchemes.bearerAuth.scheme).toBe("bearer");
  });
});
