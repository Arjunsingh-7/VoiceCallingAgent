import { describe, expect, it } from "vitest";
import { parseOrder, usableProviders } from "../src/lib/providers/failover";
import { rayaExternalId, splitRayaPhone } from "../src/lib/providers/raya-phone";
import { buildRayaTools, mergeRayaTools } from "../src/lib/raya-tools";

describe("Raya phone & failover helpers", () => {
  it("splits Indian +91 E.164 numbers into countryCode and 10-digit toNumber", () => {
    expect(splitRayaPhone("+919876543210")).toEqual({ countryCode: "91", toNumber: "9876543210" });
    expect(splitRayaPhone("9876543210")).toEqual({ countryCode: "91", toNumber: "9876543210" });
    expect(splitRayaPhone("09876543210")).toEqual({ countryCode: "91", toNumber: "9876543210" });
  });

  it("handles non-Indian E.164 numbers and custom default country code", () => {
    expect(splitRayaPhone("+14155550123", "91")).toEqual({ countryCode: "1", toNumber: "4155550123" });
    expect(splitRayaPhone("+447911123456", "44")).toEqual({ countryCode: "44", toNumber: "7911123456" });
  });

  it("builds unique org-scoped external ids", () => {
    expect(rayaExternalId(7, "call_abc")).toBe("raya:7:call_abc");
  });

  it("includes raya in provider failover order", () => {
    expect(parseOrder("raya,vapi,dograh")).toEqual(["raya", "vapi", "dograh"]);
    const usable = usableProviders(["vapi", "raya"], {
      vapi: { configured: true, restingUntil: new Date(Date.now() + 60_000) },
      dograh: { configured: false, restingUntil: null },
      raya: { configured: true, restingUntil: null },
    });
    expect(usable).toEqual(["raya"]);
  });

  it("builds valid Raya llm_tools with matching placeholders and merges without duplicating", () => {
    const tools = buildRayaTools("https://ai.smart10x.in/api/hooks/org1/raya/tools", "sec_123456789012345678901234");
    expect(tools.length).toBe(8);
    for (const t of tools) {
      expect(t.type).toBe("function");
      expect(t.api_details.method).toBe("POST");
      expect(t.api_details.header.Authorization).toBe("Bearer sec_123456789012345678901234");
      expect(typeof t.api_details.speak_hold_message).toBe("boolean");
      expect(typeof t.api_details.cache_within_call).toBe("boolean");
      for (const val of Object.values(t.api_details.payload_template)) {
        const key = val.slice(2, -2);
        expect(t.function.parameters.properties[key]).toBeDefined();
      }
    }
    const merged = mergeRayaTools(
      [{ type: "function", function: { name: "custom_crm_lookup" } }, { type: "function", function: { name: "book_appointment" } }],
      tools,
    );
    expect(merged.length).toBe(9);
  });
});
