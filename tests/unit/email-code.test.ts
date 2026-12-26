import { expect, it } from "vitest";
import { codeFor, codeMail, isRightCode } from "@/lib/email-code";

const secret = "s".repeat(20);
const email = "new.person@bcp.org";
const TEN_MINUTES = 10 * 60 * 1000;
const now = 1_800_000_000_000;
const window = Math.floor(now / TEN_MINUTES);

it("makes six digits that depend on the address, the time, and the key", () => {
  const code = codeFor(email, secret, window);
  expect(code).toMatch(/^\d{6}$/);
  expect(codeFor("NEW.person@bcp.org", secret, window)).toBe(code);
  expect(codeFor("other@bcp.org", secret, window)).not.toBe(code);
  expect(codeFor(email, "t".repeat(20), window)).not.toBe(code);
  expect(codeFor(email, secret, window + 1)).not.toBe(code);
});

it("takes a code for 10 to 20 minutes, then not", () => {
  const code = codeFor(email, secret, window);
  expect(isRightCode(email, code, secret, now)).toBe(true);
  expect(isRightCode(email, `${code.slice(0, 3)} ${code.slice(3)}`, secret, now)).toBe(true);
  expect(isRightCode(email, code, secret, now + TEN_MINUTES)).toBe(true);
  expect(isRightCode(email, code, secret, now + 2 * TEN_MINUTES)).toBe(false);
  for (const bad of [undefined, null, "", "12345", "1234567", "abcdef", `${code}0`])
    expect(isRightCode(email, bad, secret, now)).toBe(false);
});

it("is a plain-text email with the code and no link", () => {
  const mail = codeMail(email, "012345", "Bellcurve <noreply@example.com>");
  expect(mail).toMatchObject({ to: email, subject: "Your Bellcurve code is 012345" });
  expect(mail.text).toContain("012345");
  expect(mail.text).not.toMatch(/https?:|www\./);
  expect("html" in mail).toBe(false);
});
