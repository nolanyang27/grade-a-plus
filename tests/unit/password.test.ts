import { describe, expect, it } from "vitest";
import { cleanPassword, passwordProblem, temporaryPassword } from "@/lib/password";

const EMAIL = "maya.rivera27@bcp.org";
const why = (password: string) => passwordProblem(password, EMAIL);

describe("passwords students can use", () => {
  it.each([
    "river otter piano",
    "correct horse battery staple",
    "purple-lamp-44-cactus",
    "Tr0mbone&Waffle",
    "x7$kQ2mV9z",
    "lamp moss",
    "x7$kQ2mV",
    "tortuga montaña lluvia",
    "dragonfly cabinet moss",
    "a".repeat(3) + " quick brown foxes jumped over my lazy homework at noon",
    "abcd mnop river otter piano lamp cactus waffle trombone moss cabinet 42!",
  ])("takes %s", (p) => expect(why(p)).toBeNull());
  it("takes every temporary password, and never makes the same one twice", () => {
    const made = Array.from({ length: 500 }, temporaryPassword);
    expect(new Set(made).size).toBe(500);
    for (const p of made) {
      expect(p).toMatch(/^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/);
      expect(p.length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe("passwords that are refused", () => {
  it.each(["", "short", "7 chars", "🦦🦦🦦"])("too short: %j", (p) => expect(why(p)).toMatch(/at least 8/));
  it("too long for bcrypt, counted in bytes", () => {
    const long = "river otter piano lamp cactus waffle trombone moss cabinet window kettle";
    expect(Buffer.byteLength(long)).toBe(72);
    expect(why(long)).toBeNull();
    expect(why(long + "x")).toMatch(/72 characters/);
    expect(why("ñ river otter" + "é".repeat(35))).toMatch(/72 characters/);
  });
  it.each([
    "password",
    "12345678",
    "gobells1",
    "bells2027",
    "password123",
    "Password2027!",
    "P@ssw0rd1234",
    "passwordpassword",
    "qwertyuiop",
    "1234567890",
    "0987654321",
    "1q2w3e4r5t",
    "iloveyou2024",
    "letmein12345",
    "bellarmine27",
    "Bellarmine2027!",
    "gobells2028!",
    "GradeA+2026",
    "football1234",
    "aaaaaaaaaaaa",
    "1212121212",
    "abcdefghijkl",
    "welcome12345",
    "september2026",
  ])("too common: %s", (p) => expect(why(p)).toMatch(/Too easy to guess/));
  it.each(["maya is my name", "xRIVERAx99zk", "m.a.y.a-rivera27", "Rivera-otter-piano"])(
    "their name: %s",
    (p) => expect(why(p)).toMatch(/Leave your name out/),
  );
  it("a reason never repeats the password", () => {
    for (const p of ["password123", "maya is my name", "short", "z".repeat(80)])
      expect(why(p)).not.toContain(p);
  });
});

it("reads the same letters typed on different devices as one password", () => {
  expect(cleanPassword("montan\u0303a")).toBe(cleanPassword("monta\u00f1a"));
  expect(cleanPassword(null)).toBe("");
  expect(cleanPassword(" keeps spaces ")).toBe(" keeps spaces ");
});
