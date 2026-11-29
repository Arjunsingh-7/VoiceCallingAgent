import { describe, expect, it } from "vitest";
import { webhookAuthorized } from "../src/lib/vapi";

const SECRET = "a-very-long-shared-secret-1234567890";
const h = (init: Record<string, string>) => new Headers(init);

describe("webhook authentication (per organization)", () => {
  it("accepts the organization's secret as Bearer, x-vapi-secret or x-api-key", () => {
    expect(webhookAuthorized(h({ authorization: `Bearer ${SECRET}` }), SECRET)).toBe(true);
    expect(webhookAuthorized(h({ "x-vapi-secret": SECRET }), SECRET)).toBe(true);
    expect(webhookAuthorized(h({ "x-api-key": SECRET }), SECRET)).toBe(true);
  });
  it("refuses another organization's secret, missing or short secrets", () => {
    expect(webhookAuthorized(h({ authorization: `Bearer ${SECRET}` }), "another-organizations-secret-0987654321")).toBe(false);
    expect(webhookAuthorized(h({ authorization: "Bearer wrong" }), SECRET)).toBe(false);
    expect(webhookAuthorized(h({}), SECRET)).toBe(false);
    expect(webhookAuthorized(h({ authorization: "Bearer short" }), "short")).toBe(false);
    expect(webhookAuthorized(h({ authorization: "Bearer " }), null)).toBe(false);
  });
});
