import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { adminClient, rpc } from "@/lib/supabase/admin";

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;

/**
 * [max, window in seconds]. The ones ending in Ip are per network address. They're high because the whole school
 * may share one.
 */
const LIMITS = {
  signInEmail: [10, 10 * MINUTE],
  signInKnown: [10, 10 * MINUTE],
  signInIp: [300, 10 * MINUTE],
  joinIp: [100, 10 * MINUTE],
  createIp: [300, HOUR],
  codeSend: [5, HOUR],
  codeSendIp: [200, HOUR],
  codeTry: [8, 10 * MINUTE],
  codeTryDay: [30, DAY],
  changePassword: [5, 10 * MINUTE],
  quizStart: [20, MINUTE],
  quizDay: [200, DAY],
  answer: [60, MINUTE],
  game: [20, MINUTE],
  star: [60, MINUTE],
  vote: [60, MINUTE],
  report: [20, DAY],
  groupCreate: [5, DAY],
  groupJoin: [20, DAY],
  export: [5, HOUR],
  any: [300, MINUTE],
} as const;

export const isDaily = (limit: keyof typeof LIMITS) => LIMITS[limit][1] === DAY;

/** Emails and IP addresses are hashed, so the limiter table holds no personal data. The tests build the same key. */
const keyFor = (limit: keyof typeof LIMITS, who: string) =>
  `${limit}:${createHash("sha256").update(who.toLowerCase()).digest("hex").slice(0, 32)}`;

export async function allow(limit: keyof typeof LIMITS, who: string): Promise<boolean> {
  const [max, seconds] = LIMITS[limit];
  return rpc<boolean>("check_rate_limit", {
    p_key: keyFor(limit, who),
    p_max: max,
    p_window_seconds: seconds,
  });
}

/** Looks without counting. Requests can slip past it at the same moment, so allow() still has to decide. */
async function usedUp(limit: keyof typeof LIMITS, who: string): Promise<boolean> {
  const [max, seconds] = LIMITS[limit];
  const start = new Date(Math.floor(Date.now() / 1000 / seconds) * seconds * 1000).toISOString();
  const { data, error } = await adminClient()
    .from("rate_limits")
    .select("count")
    .eq("key", keyFor(limit, who))
    .eq("window_start", start)
    .maybeSingle();
  if (error) throw new Error(`rate_limits: ${error.code}`);
  return (data?.count ?? 0) >= max;
}

/**
 * For limits on one email and on the network it came from. A request refused for its email doesn't use up the network
 * that a whole class may share. A network that's out of tries can't use up other students' emails either.
 */
export async function allowEmail(email: string, ip: string): Promise<boolean> {
  if (await usedUp("signInIp", ip)) return false;
  return (await allow("signInEmail", email)) && (await allow("signInIp", ip));
}

/** Vercel sets x-real-ip itself, so a visitor can't forge it. */
export async function clientIp(): Promise<string> {
  return (await headers()).get("x-real-ip") ?? "local";
}
