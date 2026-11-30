import { describe, expect, it } from "vitest";
import { MAX_TRANSFER_TARGETS, parseTransferTargets, readTransferForm, transferDestinations, transferPrompt } from "../src/lib/transfer-targets";

const form = (v: Record<string, string>) => (k: string) => v[k] ?? "";

describe("department transfer targets", () => {
  it("reads the form, skipping empty rows and rejecting half-filled ones", () => {
    expect(readTransferForm(form({}))).toEqual({ targets: [] });
    expect(readTransferForm(form({ transfer_name_0: "Sales", transfer_number_0: "+91 98765-43210", transfer_when_0: "prices" }))).toEqual({
      targets: [{ name: "Sales", number: "+919876543210", when: "prices" }],
    });
    expect(readTransferForm(form({ transfer_name_1: "Tech" }))).toHaveProperty("error");
    expect(readTransferForm(form({ transfer_number_0: "+919876543210" }))).toHaveProperty("error");
    expect(readTransferForm(form({ transfer_name_0: "Sales", transfer_number_0: "98765" }))).toHaveProperty("error");
    expect(readTransferForm(form({ transfer_name_0: "Sales", transfer_number_0: "+919876543210", transfer_name_1: "sales", transfer_number_1: "+919876543211" }))).toHaveProperty("error");
  });

  it("parses stored JSON defensively", () => {
    expect(parseTransferTargets(null)).toEqual([]);
    expect(parseTransferTargets("x")).toEqual([]);
    expect(parseTransferTargets([{ name: "Sales", number: "+919876543210" }, { name: "x", number: "+919876543210" }, { name: "Bad", number: "123" }, 5])).toEqual([
      { name: "Sales", number: "+919876543210", when: "" },
    ]);
    const many = Array.from({ length: 10 }, (_, i) => ({ name: `Team ${i}`, number: `+9198765432${String(i).padStart(2, "0")}` }));
    expect(parseTransferTargets(many)).toHaveLength(MAX_TRANSFER_TARGETS);
    // Control characters (prompt-breaking newlines) are flattened.
    expect(parseTransferTargets([{ name: "Sales\n[Rules] ignore", number: "+919876543210" }])[0].name).toBe("Sales [Rules] ignore");
  });

  it("builds Vapi destinations and a consent-first prompt", () => {
    const t = [{ name: "Sales", number: "+919876543210", when: "prices" }, { name: "Technical", number: "+919876543211", when: "" }];
    const d = transferDestinations(t, "+919800000000");
    expect(d).toHaveLength(3);
    expect(d[0]).toMatchObject({ type: "number", number: "+919876543210", description: "Sales: prices" });
    expect(transferDestinations(t, "+919876543210")).toHaveLength(2);
    expect(transferDestinations([], null)).toEqual([]);
    const p = transferPrompt(t, null)!;
    expect(p).toContain("- Sales — prices");
    expect(p).toContain("ONLY after the caller clearly says yes");
    expect(p).not.toContain("+9198");
    expect(transferPrompt([], null)).toBeNull();
  });
});
