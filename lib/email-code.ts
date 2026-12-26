import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * A six-digit code emailed at sign-up, so only someone who can read the inbox can make the account. Nothing is
 * stored: the code comes from the address and the current 10 minutes, signed with a key only the server has. A code
 * works for the 10 minutes it was made in and the 10 after.
 */
const WINDOW_MS = 10 * 60 * 1000;
export const CODE_MINUTES = 10;

type Mail = { from: string; to: string; subject: string; text: string };

/** Off unless EMAIL_CODE is "on". EMAIL_CODE_TEST names addresses that get the step anyway, to try it first. */
export function needsEmailCode(email: string): boolean {
  const { EMAIL_CODE, EMAIL_CODE_TEST = "" } = env();
  if (EMAIL_CODE === "on") return true;
  return EMAIL_CODE_TEST.split(",").some((test) => test.trim().toLowerCase() === email);
}

const windowAt = (now: number) => Math.floor(now / WINDOW_MS);

export function codeFor(email: string, secret: string, window: number): string {
  const key = createHmac("sha256", secret).update("grade-a-plus email code v1").digest();
  const mac = createHmac("sha256", key).update(`${email.toLowerCase()}:${window}`).digest();
  return String(mac.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

/** Spaces and dashes are fine, since people copy codes in pieces. */
export function isRightCode(email: string, typed: unknown, secret: string, now = Date.now()): boolean {
  const clean = String(typed ?? "").replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const window = windowAt(now);
  // Both are checked every time, so how long this takes says nothing.
  const matches = [window, window - 1].map((w) =>
    timingSafeEqual(Buffer.from(codeFor(email, secret, w)), Buffer.from(clean)),
  );
  return matches.some(Boolean);
}

/** Plain text, so there's nothing for a filter to call a link or a tracker. */
export function codeMail(email: string, code: string, from: string): Mail {
  return {
    from,
    to: email,
    subject: `Your Bellcurve code is ${code}`,
    text: [
      `Your Bellcurve code is ${code}.`,
      "",
      `Type it on the sign-up page to finish making your account. It works for ${CODE_MINUTES} minutes.`,
      "",
      "If you didn't try to make an account, you can ignore this email. Nobody can make one without this code.",
    ].join("\n"),
  };
}

/** True once Resend has the email. Only the status is logged, never the address or the code. */
export async function sendEmailCode(email: string, now = Date.now()): Promise<boolean> {
  const { RESEND_API_KEY: key, SUPABASE_SECRET_KEY: secret, EMAIL_FROM } = env();
  if (!key || !EMAIL_FROM) {
    console.error(`Sign-up code email failed: no ${key ? "EMAIL_FROM" : "RESEND_API_KEY"}`);
    return false;
  }
  const mail = codeMail(email, codeFor(email, secret, windowAt(now)), EMAIL_FROM);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(mail),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("Sign-up code email failed:", res.status);
    return res.ok;
  } catch {
    console.error("Sign-up code email failed: no response");
    return false;
  }
}
