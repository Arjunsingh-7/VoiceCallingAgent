import { describe, expect, it } from "vitest";
import { activeRatio, countMap, failedLoginsElevated, rankWorkspaces } from "../src/lib/admin/login-math";

describe("admin login metric helpers", () => {
  it("never divides by zero", () => {
    expect(activeRatio(0, 0)).toBe("—");
    expect(activeRatio(3, 0)).toBe("—");
    expect(activeRatio(null, undefined)).toBe("—");
    expect(activeRatio(Number.NaN, 4)).toBe("0 / 4 (0%)");
    expect(activeRatio(3, 4)).toBe("3 / 4 (75%)");
    expect(activeRatio(9, 4)).toBe("9 / 4 (100%)");
    expect(activeRatio(-2, 4)).toBe("0 / 4 (0%)");
  });

  it("flags failed sign-in spikes only when they matter", () => {
    expect(failedLoginsElevated(0, 0)).toBe(false);
    expect(failedLoginsElevated(null, null)).toBe(false);
    expect(failedLoginsElevated(4, 0)).toBe(false);
    expect(failedLoginsElevated(5, 2)).toBe(true);
    expect(failedLoginsElevated(10, 40)).toBe(false);
    expect(failedLoginsElevated(25, 400)).toBe(true);
  });

  it("ranks workspaces and drops idle ones", () => {
    const row = (orgId: number, a: number, l: number, f = 0) => ({ orgId, orgName: `W${orgId}`, activeUsers7d: a, totalUsers: 5, loginCount7d: l, failedLoginCount7d: f });
    expect(rankWorkspaces([])).toEqual([]);
    const ranked = rankWorkspaces([row(1, 1, 9), row(2, 3, 1), row(3, 0, 0), row(4, 1, 9), row(5, 0, 0, 7)]);
    expect(ranked.map((r) => r.orgId)).toEqual([2, 1, 4, 5]);
    expect(rankWorkspaces([row(1, 1, 1), row(2, 2, 2)], 1).map((r) => r.orgId)).toEqual([2]);
  });

  it("reads groupBy rows safely", () => {
    const m = countMap([{ organizationId: 1, _count: { _all: 3 } }, { organizationId: null, _count: { _all: 9 } }, { organizationId: 2, _count: 4 }]);
    expect([...m.entries()]).toEqual([[1, 3], [2, 4]]);
    expect(countMap([]).size).toBe(0);
  });
});
