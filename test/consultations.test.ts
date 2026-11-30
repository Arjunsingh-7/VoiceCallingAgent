import { describe, expect, it } from "vitest";
import { CONSULTATION_SHEET_HEADER, consultationRow, isConsultationStatus, phoneEnding, safeCell } from "../src/lib/consultation-logic";
import { TOOL_INPUTS } from "../src/lib/call-logic";
import { buildSystemPrompt, type AgentSettings } from "../src/lib/agent-config";
import tools from "../vapi/tools.json";

describe("consultations", () => {
  it("validates the tool input", () => {
    const s = TOOL_INPUTS.book_consultation;
    expect(s.safeParse({ name: "Ravi" }).success).toBe(true);
    expect(s.safeParse({ name: "Ravi", date: "2026-12-05", time: "9:30", email: "" }).success).toBe(true);
    expect(s.safeParse({ name: "R" }).success).toBe(false);
    expect(s.safeParse({ name: "Ravi", date: "2026-02-30" }).success).toBe(false);
    expect(tools.some((t) => t.function.name === "book_consultation")).toBe(true);
    for (const t of tools) expect(Object.keys(TOOL_INPUTS)).toContain(t.function.name);
  });

  it("writes a safe spreadsheet row", () => {
    expect(safeCell("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(safeCell("+919876543210")).toBe("'+919876543210");
    expect(safeCell(null)).toBe("");
    const row = consultationRow(
      { id: 7, createdAt: new Date("2026-11-30T10:00:00Z"), name: "Ravi", phone: "+919876543210", email: null, topic: "=cmd", preferredLabel: null, status: "interested", isTest: true, callId: 42, agentName: "Desk" },
      "https://app.example.com",
    );
    expect(row).toHaveLength(CONSULTATION_SHEET_HEADER.length);
    expect(row[0]).toBe("7");
    expect(row[5]).toBe("Interested");
    expect(row[7]).toBe("'=cmd");
    expect(row[10]).toBe("yes");
    expect(row[11]).toBe("https://app.example.com/app/calls/42");
    expect(phoneEnding("+919876543210")).toBe("3210");
    expect(phoneEnding("12")).toBe("");
    expect(isConsultationStatus("done")).toBe(true);
    expect(isConsultationStatus("hacked")).toBe(false);
  });

  it("teaches the agent to offer a consultation and a hand-over", () => {
    const cfg: AgentSettings = {
      businessName: "Sun Solar", agentName: "Priya", agentInstructions: null, language: "en", voiceProvider: "vapi", voiceId: "x", voiceModel: null,
      voiceSpeed: 1, llmModel: "gpt-4o-mini", timezone: "Asia/Kolkata", followUpHours: 24, transferNumber: null,
      transferTargets: [{ name: "Sales", number: "+919876543210", when: "prices" }],
    };
    const p = buildSystemPrompt(cfg, "general", null, null);
    expect(p).toContain("book_consultation");
    expect(p).toContain("Connecting the caller to a person");
    expect(p).not.toContain("+919876543210");
  });
});
