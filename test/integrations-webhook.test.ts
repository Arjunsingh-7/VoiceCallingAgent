import { describe, expect, it } from "vitest";
import { assertPublicHttpsUrl, checkUrlFormat, isPrivateAddress } from "../src/lib/automation/safe-url";
import { MAX_ATTEMPTS, getPath, mapPayload, nextRetryDelayMs, retryableStatus, signBody, verifySignature } from "../src/lib/integrations/webhook";

describe("webhook signing", () => {
  it("signs timestamp.body with HMAC-SHA256 and verifies in constant time", () => {
    const body = JSON.stringify({ event: "call.completed", id: "x" });
    const ts = Math.floor(Date.now() / 1000);
    const sig = signBody("s3cret", ts, body);
    expect(sig).toMatch(/^sha256=[a-f0-9]{64}$/);
    expect(verifySignature("s3cret", String(ts), body, sig)).toBe(true);
    expect(verifySignature("other", String(ts), body, sig)).toBe(false);
    expect(verifySignature("s3cret", String(ts), body + " ", sig)).toBe(false);
    // Replays older than 5 minutes are rejected.
    expect(verifySignature("s3cret", String(ts - 600), body, signBody("s3cret", ts - 600, body))).toBe(false);
  });
});

describe("payload mapping", () => {
  const body = { event: "lead.qualified", id: "k1", data: { callId: 7, lead: { status: "hot", score: 82 }, answers: [{ key: "budget", value: "80 lakh" }] } };
  it("reads dotted paths including array indexes", () => {
    expect(getPath(body, "data.lead.score")).toBe(82);
    expect(getPath(body, "data.answers.0.value")).toBe("80 lakh");
    expect(getPath(body, "data.missing.x")).toBeUndefined();
  });
  it("returns the full body without a mapping, otherwise only the mapped keys plus event and id", () => {
    expect(mapPayload(body, null)).toBe(body);
    expect(mapPayload(body, {})).toBe(body);
    expect(mapPayload(body, { score: "data.lead.score", status: "data.lead.status", nothing: "data.nope" })).toEqual({ event: "lead.qualified", id: "k1", score: 82, status: "hot", nothing: null });
  });
});

describe("retries", () => {
  it("backs off 1 m, 5 m, 30 m, 2 h, 6 h and gives up after 6 attempts", () => {
    expect([1, 2, 3, 4, 5].map((a) => nextRetryDelayMs(a)! / 60_000)).toEqual([1, 5, 30, 120, 360]);
    expect(nextRetryDelayMs(MAX_ATTEMPTS)).toBeNull();
    expect(MAX_ATTEMPTS).toBe(6);
  });
  it("retries server errors, timeouts and rate limits, not other 4xx", () => {
    expect(retryableStatus(500)).toBe(true);
    expect(retryableStatus(503)).toBe(true);
    expect(retryableStatus(429)).toBe(true);
    expect(retryableStatus(408)).toBe(true);
    expect(retryableStatus(400)).toBe(false);
    expect(retryableStatus(401)).toBe(false);
    expect(retryableStatus(404)).toBe(false);
  });
});

describe("SSRF protection", () => {
  it("knows private, loopback, link-local, CGNAT and IPv6 internal ranges", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "224.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("accepts only public https URLs without credentials", () => {
    expect(checkUrlFormat("https://n8n.example.com/webhook/abc").hostname).toBe("n8n.example.com");
    for (const bad of ["http://n8n.example.com/x", "https://user:pw@n8n.example.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://[::1]/x", "https://intranet/x", "https://box.local/x", "https://a.example.com:22/x", "ftp://x.example.com", "not a url"]) {
      expect(() => checkUrlFormat(bad), bad).toThrow();
    }
  });
  it("checks IP-literal hosts without DNS", async () => {
    await expect(assertPublicHttpsUrl("https://169.254.169.254/latest/meta-data")).rejects.toThrow();
    await expect(assertPublicHttpsUrl("https://8.8.8.8/hook")).resolves.toBeInstanceOf(URL);
  });
});
