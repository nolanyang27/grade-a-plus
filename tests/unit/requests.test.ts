import { describe, expect, it } from "vitest";
import { classKey, isPage } from "@/lib/requests";

describe("classKey", () => {
  it.each([
    ["AP US History", "ap us history"],
    ["  ap  u.s. HISTORY ", "ap us history"],
    ["AP Français", "ap francais"],
    ["Law & Ethics", "law and ethics"],
    ["Law and Ethics", "law and ethics"],
    ["Pre-Calculus (Honors)", "pre calculus honors"],
    ["Teacher’s Choice", "teachers choice"],
    ["Intro to C++", "intro to c++"],
  ])("%s", (name, key) => expect(classKey(name)).toBe(key));
  it("doesn't guess that a short form means a longer name", () => {
    expect(classKey("APUSH")).not.toBe(classKey("AP US History"));
    expect(classKey("Spanish 2")).not.toBe(classKey("Spanish 3"));
  });
});

describe("isPage", () => {
  it.each(["/", "/courses", "/c/apush/u1/learn/1-1-first-topic"])("%s", (p) => expect(isPage(p)).toBe(true));
  it.each([
    "",
    "courses",
    "//evil.com",
    "/\\evil.com",
    "https://evil.com",
    "/c/../api/export",
    "/api/export",
    "/sign-in",
    "/courses?name=Ada",
    "/courses#x",
    `/${"a".repeat(200)}`,
  ])("refuses %s", (p) => expect(isPage(p)).toBe(false));
});
