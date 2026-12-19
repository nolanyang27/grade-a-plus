import { describe, expect, it } from "vitest";
import { checkBody, explain, mutedMessage } from "@/lib/community/rules";

describe("checkBody", () => {
  it("returns the cleaned text", () => expect(checkBody("  E = mc²\u200b  ")).toEqual({ body: "E = mc²" }));
  it("counts 500 characters the way the database does", () => {
    expect(checkBody("é".repeat(500))).toHaveProperty("body");
    expect(checkBody("😀".repeat(500))).toHaveProperty("body");
    expect(checkBody("é".repeat(501))).toHaveProperty("error");
  });
  it.each([
    ["", "Write something"],
    ["\u200b \u2800", "Write something"],
    ["see example.com", "Links and contact info aren't allowed"],
    [atob("c2gxdA=="), "language isn't allowed"],
  ])("refuses %j", (raw, reason) => expect((checkBody(raw) as { error: string }).error).toContain(reason));
  it("keeps HTML as the plain characters it is", () =>
    expect(checkBody("<script>alert(1)</script>")).toEqual({ body: "<script>alert(1)</script>" }));
});

describe("explain", () => {
  const codes = "muted not_onboarded topic_required too_fast daily_limit duplicate too_late not_found".split(
    " ",
  );
  it("has a different sentence for every code the database returns", () => {
    const all = codes.map((c) => explain(c));
    expect(new Set(all).size).toBe(codes.length);
    for (const [i, text] of all.entries()) expect(text, codes[i]).not.toMatch(/_|error/);
  });
  it("names the right daily limit", () => {
    expect(explain("daily_limit")).toContain("10 comments");
    expect(explain("daily_limit", { isReply: true })).toContain("20 replies");
  });
  it("doesn't give a reason for a late edit that might be wrong", () =>
    expect(explain("too_late")).toBe("This comment can't be edited anymore."));
  it("never shows an unknown code", () => expect(explain("pg_boom")).not.toContain("pg_boom"));
  it("says when a mute ends, in school time", () => {
    expect(mutedMessage("2026-12-27T02:30:00Z")).toContain("December 26");
    expect(mutedMessage("infinity")).not.toContain("Invalid");
  });
});
