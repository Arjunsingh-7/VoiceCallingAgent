import { beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt, masked } from "../src/lib/crypto";

describe("secrets at rest", () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY = "test-encryption-key-that-is-long-enough-123";
  });
  it("encrypts and decrypts, with a different ciphertext each time", () => {
    const a = encrypt("sk_live_vapi_123");
    const b = encrypt("sk_live_vapi_123");
    expect(a).not.toBe(b);
    expect(a).not.toContain("sk_live");
    expect(decrypt(a)).toBe("sk_live_vapi_123");
  });
  it("rejects tampered or foreign data", () => {
    const a = encrypt("secret");
    const parts = a.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(decrypt(parts.join("."))).toBeNull();
    expect(decrypt("garbage")).toBeNull();
    expect(decrypt(null)).toBeNull();
  });
  it("masks keys for display", () => {
    expect(masked("abcdef1234")).toBe("••••1234");
    expect(masked(null)).toBeNull();
  });
});
