import { describe, expect, it } from "vitest";
import { scopeArgs } from "../src/lib/tenant";

describe("tenant scoping (pure)", () => {
  it("adds the organization to every read and write filter", () => {
    expect(scopeArgs("Contact", "findMany", { where: { status: "NEW" } }, 7)).toEqual({ where: { status: "NEW", organizationId: 7 } });
    expect(scopeArgs("Call", "findUnique", { where: { id: 5 } }, 7)).toEqual({ where: { id: 5, organizationId: 7 } });
    expect(scopeArgs("Call", "count", undefined, 7)).toEqual({ where: { organizationId: 7 } });
    expect(scopeArgs("Contact", "deleteMany", { where: {} }, 7)).toEqual({ where: { organizationId: 7 } });
  });
  it("tags new rows with the organization", () => {
    expect(scopeArgs("Contact", "create", { data: { phone: "+91" } }, 7)).toEqual({ data: { phone: "+91", organizationId: 7 } });
    expect(scopeArgs("KnowledgeChunk", "createMany", { data: [{ text: "a" }, { text: "b" }] }, 7)).toEqual({ data: [{ text: "a", organizationId: 7 }, { text: "b", organizationId: 7 }] });
    const up = scopeArgs("Settings", "upsert", { where: { organizationId: 7 }, create: { agentName: "A" }, update: { organizationId: 9, agentName: "B" } }, 7);
    expect(up).toEqual({ where: { organizationId: 7 }, create: { agentName: "A", organizationId: 7 }, update: { agentName: "B" } });
  });
  it("never lets an update move a row to another organization, even if a caller tries", () => {
    // A tampered filter for another organization is overridden by the signed-in organization.
    expect(scopeArgs("Contact", "update", { where: { id: 1, organizationId: 99 }, data: { organizationId: 99, name: "x" } }, 7)).toEqual({ where: { id: 1, organizationId: 7 }, data: { name: "x" } });
  });
  it("leaves child models and unknown models alone", () => {
    expect(scopeArgs("CallMessage", "findMany", { where: { callId: 1 } }, 7)).toEqual({ where: { callId: 1 } });
    expect(scopeArgs("Organization", "findUnique", { where: { id: 1 } }, 7)).toEqual({ where: { id: 1 } });
  });
});
