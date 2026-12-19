import { describe, expect, it } from "vitest";
import { isAllowedEmail, safeNext } from "@/lib/safe-next";

describe("safeNext", () => {
  it.each(["/", "/review", "/c/apush/u5/learn?x=1#term", "/settings"])("keeps %s", (p) =>
    expect(safeNext(p)).toBe(p),
  );
  it.each([
    "//evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "evil.com",
    "",
    null,
    undefined,
    ["/a"],
    "/\t/evil.com",
    "/\n/evil.com",
    "/a\\..\\b",
    "/auth/microsoft",
    "/sign-in?next=/x",
    "/" + "a".repeat(600),
  ])("sends %j home", (p) => expect(safeNext(p)).toBe("/"));
  it("stays on the site after resolving dot segments", () => {
    expect(new URL(safeNext("/..//evil.com"), "https://grade.test").origin).toBe("https://grade.test");
  });
});

describe("isAllowedEmail", () => {
  it.each(["a@bcp.org", "First.Last27@BCP.ORG"])("accepts %s", (e) => expect(isAllowedEmail(e)).toBe(true));
  it.each([
    "a@gmail.com",
    "a@bcp.org.evil.com",
    "a@sub.bcp.org",
    "a@notbcp.org",
    "a@evil.com@bcp.org",
    "a+1@bcp.org",
    "@bcp.org",
    "bcp.org",
    "",
    null,
  ])("rejects %s", (e) => expect(isAllowedEmail(e)).toBe(false));
});
