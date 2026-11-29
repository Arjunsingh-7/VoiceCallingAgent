import { describe, expect, it } from "vitest";
import { callLength, healthRange, maskEmail, opsArea } from "../src/lib/admin/privacy";

describe("admin privacy helpers", () => {
  it("masks emails without revealing their length", () => {
    expect(maskEmail("sona7611g@gmail.com")).toBe("s****g@g****.com");
    expect(maskEmail("ab@x.co.in")).toBe("a****@x****.co.in");
    expect(maskEmail("a@b.com")).toBe("a****@b****.com");
    expect(maskEmail("verylongname@company.io")).toBe("v****e@c****.io");
    expect(maskEmail(null)).toBe("—");
    expect(maskEmail("not-an-email")).toBe("****");
    expect(maskEmail("x@")).toBe("****");
  });

  it("reads filters safely", () => {
    expect(healthRange("24h")).toBe("24h");
    expect(healthRange("bad")).toBe("7d");
    expect(opsArea("wallet")).toBe("wallet");
    expect(opsArea("drop table")).toBeNull();
    expect(callLength(65)).toBe("1m 05s");
    expect(callLength(null)).toBe("—");
  });
});
