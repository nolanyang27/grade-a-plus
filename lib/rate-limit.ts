import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { rpc } from "@/lib/supabase/admin";

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;

/** [max, window in seconds] */
const LIMITS = {
  signInIp: [10, MINUTE],
  codeEmail: [3, 15 * MINUTE],
  codeEmailDay: [10, DAY],
  codeIp: [10, HOUR],
  verifyEmail: [5, 10 * MINUTE],
  verifyIp: [20, HOUR],
  answer: [60, MINUTE],
  game: [20, MINUTE],
  vote: [60, MINUTE],
  report: [20, DAY],
  feedback: [5, DAY],
  groupCreate: [5, DAY],
  groupJoin: [20, DAY],
  any: [300, MINUTE],
} as const;

export const isDaily = (limit: keyof typeof LIMITS) => LIMITS[limit][1] === DAY;

/** Emails and IP addresses are hashed, so the limiter table holds no personal data. */
export async function allow(limit: keyof typeof LIMITS, who: string): Promise<boolean> {
  const [max, seconds] = LIMITS[limit];
  const key = `${limit}:${createHash("sha256").update(who.toLowerCase()).digest("hex").slice(0, 32)}`;
  return rpc<boolean>("check_rate_limit", { p_key: key, p_max: max, p_window_seconds: seconds });
}

/** Vercel sets x-real-ip itself, so a visitor can't forge it. */
export async function clientIp(): Promise<string> {
  return (await headers()).get("x-real-ip") ?? "local";
}
