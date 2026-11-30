import { describe, expect, it } from "vitest";
import { cleanPagePath, groupSlices, parseReply, parseTicket, supportFilters } from "../src/lib/support";

const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};

describe("cleanPagePath", () => {
  it("keeps app paths and strips query and hash", () => {
    expect(cleanPagePath("/app/calls")).toBe("/app/calls");
    expect(cleanPagePath("  /app/calls/42?tab=x#top ")).toBe("/app/calls/42");
    expect(cleanPagePath("/app")).toBe("/app");
    expect(cleanPagePath("/app/")).toBe("/app");
    expect(cleanPagePath("/app/contacts/")).toBe("/app/contacts");
    expect(cleanPagePath("https://example.com/app/billing?token=secret")).toBe("/app/billing");
  });

  it("treats empty input as no page", () => {
    expect(cleanPagePath("")).toBeNull();
    expect(cleanPagePath("   ")).toBeNull();
    expect(cleanPagePath(undefined)).toBeNull();
    expect(cleanPagePath(null)).toBeNull();
    expect(cleanPagePath("?a=1")).toBeNull();
  });

  it("rejects paths outside the app and odd input", () => {
    expect(cleanPagePath("/login")).toBeUndefined();
    expect(cleanPagePath("/apple")).toBeUndefined();
    expect(cleanPagePath("app/calls")).toBeUndefined();
    expect(cleanPagePath("//evil.com/app")).toBeUndefined();
    expect(cleanPagePath("/app/../api/admin")).toBeUndefined();
    expect(cleanPagePath("/app//calls")).toBeUndefined();
    expect(cleanPagePath("/app/<script>")).toBeUndefined();
    expect(cleanPagePath("/app/calls\nX")).toBeUndefined();
    expect(cleanPagePath("javascript:alert(1)")).toBeUndefined();
    expect(cleanPagePath("https://example.com/login")).toBeUndefined();
    expect(cleanPagePath(`/app/${"a".repeat(200)}`)).toBeUndefined();
    expect(cleanPagePath(`/app/${"a".repeat(195)}`)).toHaveLength(200);
  });
});

describe("parseTicket", () => {
  const good = { category: "calls", subject: "  Calls drop  ", message: "  Every call drops after 10 seconds.  ", pagePath: "/app/calls?x=1" };

  it("trims and accepts a valid ticket", () => {
    const r = parseTicket(form(good));
    expect(r.success).toBe(true);
    expect(r.data).toEqual({ category: "calls", subject: "Calls drop", message: "Every call drops after 10 seconds.", pagePath: "/app/calls" });
  });

  it("makes the subject one line and keeps message line breaks", () => {
    const r = parseTicket(form({ ...good, subject: "Line one\r\nBcc: x@y.z", message: "First line\r\nsecond line\u0007" }));
    expect(r.data?.subject).toBe("Line one Bcc: x@y.z");
    expect(r.data?.message).toBe("First line\nsecond line");
  });

  it("page is optional", () => {
    const fd = form(good);
    fd.delete("pagePath");
    expect(parseTicket(fd).data?.pagePath).toBeNull();
    expect(parseTicket(form({ ...good, pagePath: "" })).data?.pagePath).toBeNull();
  });

  it("rejects empty, too long, unknown category and bad page", () => {
    expect(parseTicket(form({ ...good, subject: "   " })).success).toBe(false);
    expect(parseTicket(form({ ...good, message: "     " })).success).toBe(false);
    expect(parseTicket(form({ ...good, subject: "x".repeat(141) })).success).toBe(false);
    expect(parseTicket(form({ ...good, subject: "x".repeat(140) })).success).toBe(true);
    expect(parseTicket(form({ ...good, message: "x".repeat(4001) })).success).toBe(false);
    expect(parseTicket(form({ ...good, message: "x".repeat(4000) })).success).toBe(true);
    expect(parseTicket(form({ ...good, category: "billing" })).success).toBe(false);
    expect(parseTicket(form({ ...good, pagePath: "/login" })).success).toBe(false);
    const fd = form(good);
    fd.delete("category");
    expect(parseTicket(fd).success).toBe(false);
  });
});

describe("parseReply", () => {
  it("accepts a status with or without a reply", () => {
    expect(parseReply(form({ id: "7", status: "resolved", reply: "  Fixed now.  " })).data).toEqual({ id: 7, status: "resolved", reply: "Fixed now." });
    expect(parseReply(form({ id: "7", status: "in_progress" })).data).toEqual({ id: 7, status: "in_progress", reply: "" });
  });

  it("rejects bad ids, statuses and long replies", () => {
    expect(parseReply(form({ id: "abc", status: "open" })).success).toBe(false);
    expect(parseReply(form({ id: "-1", status: "open" })).success).toBe(false);
    expect(parseReply(form({ id: "1.5", status: "open" })).success).toBe(false);
    expect(parseReply(form({ id: "1", status: "closed" })).success).toBe(false);
    expect(parseReply(form({ id: "1", status: "open", reply: "x".repeat(4001) })).success).toBe(false);
  });
});

describe("admin list helpers", () => {
  it("reads filters safely", () => {
    expect(supportFilters({})).toEqual({ status: "all", category: null, page: 1 });
    expect(supportFilters({ status: "open", category: "payment", page: "3" })).toEqual({ status: "open", category: "payment", page: 3 });
    expect(supportFilters({ status: "x", category: "y", page: "-4" })).toEqual({ status: "all", category: null, page: 1 });
  });

  it("pages across open, in progress and resolved groups", () => {
    expect(groupSlices([3, 2, 10], 1, 4)).toEqual([{ group: 0, skip: 0, take: 3 }, { group: 1, skip: 0, take: 1 }]);
    expect(groupSlices([3, 2, 10], 2, 4)).toEqual([{ group: 1, skip: 1, take: 1 }, { group: 2, skip: 0, take: 3 }]);
    expect(groupSlices([3, 2, 10], 4, 4)).toEqual([{ group: 2, skip: 7, take: 3 }]);
    expect(groupSlices([3, 2, 10], 5, 4)).toEqual([]);
    expect(groupSlices([0, 0, 0], 1, 25)).toEqual([]);
    expect(groupSlices([30], 2, 25)).toEqual([{ group: 0, skip: 25, take: 5 }]);
  });
});
