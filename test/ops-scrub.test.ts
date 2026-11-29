import { describe, expect, it } from "vitest";
import { scrub } from "../src/lib/ops";

describe("ops log privacy", () => {
  it("removes phone numbers, emails, links, keys and ids", () => {
    const out = scrub(
      "Call to +91 98765 43210 for asha@example.com failed: https://api.example.com/x?token=abc Bearer sk_live_ABCDEF123456 id 3f2b9c1e-1111-4222-8333-944455556666 token AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    );
    expect(out).not.toMatch(/98765|asha@|api\.example|sk_live|3f2b9c1e|AAAAAAAA/);
    expect(out).toContain("[number]");
    expect(out).toContain("[email]");
    expect(out).toContain("[link]");
    expect(out).toContain("[secret]");
    expect(out).toContain("[id]");
  });
  it("keeps the useful part of the message", () => {
    expect(scrub("Vapi POST /call → 402: Insufficient credits")).toBe("Vapi POST /call → 402: Insufficient credits");
    expect(scrub("x".repeat(900)).length).toBeLessThanOrEqual(500);
  });
});
