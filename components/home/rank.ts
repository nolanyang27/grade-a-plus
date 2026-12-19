import "server-only";
import { rpc } from "@/lib/supabase/admin";

const KEEP = 60_000;
const kept = new Map<string, { at: number; xp: number; rank: number | null }>();

/**
 * Their place this week, kept for a minute in this server's memory, or until their own XP changes. Null with no XP
 * yet. Not `unstable_cache`: after the minute is up it would still show the old rank once more.
 */
export async function weekRank(user: string, xp: number): Promise<number | null> {
  if (xp === 0) return null;
  const last = kept.get(user);
  if (last && last.xp === xp && Date.now() - last.at < KEEP) return last.rank;
  const rows = await rpc<{ rank: number; is_me: boolean }[]>("get_leaderboard", {
    p_user: user,
    p_period: "week",
    p_scope: "everyone",
    p_scope_id: null,
    p_limit: 0,
  });
  const rank = rows.find((r) => r.is_me)?.rank ?? null;
  if (kept.size > 5000) kept.clear();
  kept.set(user, { at: Date.now(), xp, rank });
  return rank;
}
