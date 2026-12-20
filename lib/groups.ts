import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { z } from "zod";
import type { Board } from "@/lib/board";
import { rpc } from "@/lib/supabase/admin";

/** `rank` is null until they earn XP. */
export type BoardRow = { rank: number | null; nickname: string; xp: number; is_me: boolean };
export type GroupSummary = { id: string; name: string; isOwner: boolean; members: number };
export type Member = { key: string; nickname: string; isOwner: boolean; isMe: boolean };
export type Group = {
  id: string;
  name: string;
  code: string;
  isOwner: boolean;
  /** Both leave out hidden students. */
  weekXp: number;
  weekSeconds: number;
  members: Member[];
};

export const myGroups = cache((userId: string) => rpc<GroupSummary[]>("my_groups", { p_user: userId }));

/** Null when the group doesn't exist or this student isn't in it. */
export const getGroup = cache(async (userId: string, id: string) =>
  z.uuid().safeParse(id).success ? rpc<Group | null>("get_group", { p_user: userId, p_group: id }) : null,
);

export const BOARD_SIZE = 100;

// The minute is part of the key because unstable_cache hands back an old entry once before replacing it, which
// after a quiet weekend would be last week's board.
const cachedBoard = unstable_cache(
  (userId: string, period: Board["period"], scope: string, scopeId: string | null, _minute: number) =>
    rpc<BoardRow[]>("get_leaderboard", {
      p_user: userId,
      p_period: period,
      p_scope: scope,
      p_scope_id: scopeId,
      p_limit: BOARD_SIZE,
    }),
  ["leaderboard"],
  { revalidate: 60, tags: ["leaderboard"] },
);

/** For a group, check membership first: this can be up to a minute old. */
export const getBoard = (userId: string, { period, course, group }: Board) =>
  cachedBoard(
    userId,
    period,
    course ? "course" : group ? "group" : "everyone",
    course ?? group ?? null,
    Math.floor(Date.now() / 60_000),
  );
