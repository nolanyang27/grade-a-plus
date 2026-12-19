import { describe, expect, it } from "vitest";
import { boardUrl, readBoard } from "@/lib/board";
import { checkGroupName, cleanCode } from "@/lib/group-input";

describe("leaderboard address", () => {
  const read = (params: Record<string, string | string[] | undefined>) =>
    readBoard(params, ["apush"], ["g1"]);

  it("defaults to everyone this week", () => {
    expect(read({})).toEqual({ board: { period: "week" }, missing: false });
    expect(boardUrl({ period: "week" })).toBe("/leaderboard");
  });

  it("reads back what it writes", () => {
    for (const board of [
      { period: "all" },
      { period: "week", course: "apush" },
      { period: "all", group: "g1" },
    ] as const) {
      const params = Object.fromEntries(new URL(boardUrl(board), "http://x").searchParams);
      expect(read(params)).toEqual({ board, missing: false });
    }
  });

  it("falls back to everyone for a course or group the student can't see", () => {
    expect(read({ course: "nope", period: "all" })).toEqual({ board: { period: "all" }, missing: true });
    expect(read({ group: "g2" })).toEqual({ board: { period: "week" }, missing: true });
  });

  it("survives a mangled address", () => {
    expect(read({ period: "year", course: ["apush", "x"] })).toEqual({
      board: { period: "week" },
      missing: true,
    });
  });
});

describe("group names", () => {
  it("tidies the name", () => {
    expect(checkGroupName("  Period\n3   APUSH \u200b")).toEqual({ name: "Period 3 APUSH" });
  });
  it("needs 2 to 40 characters", () => {
    for (const bad of ["", "a", " \u200b ", "x".repeat(41)])
      expect(checkGroupName(bad)).toHaveProperty("error");
    expect(checkGroupName("x".repeat(40))).toHaveProperty("name");
    // Postgres counts characters, not UTF-16 units.
    expect(checkGroupName("𐐷")).toHaveProperty("error");
    expect(checkGroupName("𐐷".repeat(40))).toHaveProperty("name");
  });
  it("blocks profanity", () => {
    expect(checkGroupName("fuck math")).toHaveProperty("error");
  });
});

describe("invite codes", () => {
  it("accepts how people type them", () => {
    expect(cleanCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(cleanCode("ABCD 2345")).toBe("ABCD2345");
  });
  it("refuses anything that can't be a code", () => {
    for (const bad of ["", "ABC", "ABCD23456", "ABCD234!", "'; drop"]) expect(cleanCode(bad)).toBeNull();
  });
});
