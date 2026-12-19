import "server-only";
import { unstable_cache } from "next/cache";
import type { Unit } from "@/lib/content/types";
import { ago, duration } from "@/lib/format";
import { rpc } from "@/lib/supabase/admin";
import type { Kind } from "./limits";

export const PAGE = 20;
export const MAX_PAGES = 25;
/** The most `get_comments` returns in one call. */
const CHUNK = 50;

export type StudierSort = "time" | "week" | "mastery";
export type FeedSort = "new" | "helpful";

type StudierRow = {
  rank: number;
  nickname: string;
  total_seconds: number;
  week_seconds: number;
  proficient_count: number;
  last_active: string;
  is_me: boolean;
};
export type Studier = {
  rank: number;
  nickname: string;
  time: string;
  week: string;
  proficient: number;
  lastActive: string;
  isMe: boolean;
};

const studierRows = unstable_cache(
  (user: string, unit: string, sort: StudierSort) =>
    rpc<StudierRow[]>("get_unit_studiers", { p_user: user, p_unit: unit, p_sort: sort }),
  ["unit-studiers"],
  { revalidate: 60 },
);

/** The top 25, then this student's own row if it's further down. Students who hid themselves aren't in it. */
export async function getStudiers(user: string, unit: string, sort: StudierSort): Promise<Studier[]> {
  return (await studierRows(user, unit, sort)).map((r) => ({
    rank: r.rank,
    nickname: r.nickname,
    time: duration(r.total_seconds),
    week: duration(r.week_seconds),
    proficient: r.proficient_count,
    lastActive: ago(r.last_active),
    isMe: r.is_me,
  }));
}

type CommentRow = {
  id: number;
  kind: Kind;
  topic: string | null;
  status: "visible" | "deleted";
  body: string;
  author: string | null;
  isMine: boolean;
  team: boolean;
  resolution: "fixed" | "not_a_mistake" | null;
  resolutionNote: string | null;
  reported: boolean;
  edited: boolean;
  createdAt: string;
  canEdit: boolean;
  helpful: number;
  voted: boolean;
};
/** Everything the browser gets about a comment. No user ids, and the author is a nickname. */
export type Comment = Omit<CommentRow, "topic" | "createdAt"> & {
  topic: { slug: string; label: string } | null;
  when: string;
};
export type Thread = Comment & { replies: Comment[] };

export async function getFeed(
  user: string,
  unit: Unit,
  filter: { sort: FeedSort; kind: Kind | null; topic: string | null; pages: number },
): Promise<{ threads: Thread[]; more: boolean }> {
  const wanted = filter.pages * PAGE;
  const offsets = Array.from({ length: Math.ceil((wanted + 1) / CHUNK) }, (_, i) => i * CHUNK);
  const chunks = await Promise.all(
    offsets.map((offset) =>
      rpc<(CommentRow & { replies: CommentRow[] })[]>("get_comments", {
        p_user: user,
        p_unit: unit.id,
        p_sort: filter.sort,
        p_kind: filter.kind,
        p_topic: filter.topic,
        p_offset: offset,
        p_limit: Math.min(CHUNK, wanted + 1 - offset),
      }),
    ),
  );
  const loaded = chunks.flat();
  // A post that arrives while the parts load can push another one into two of them.
  const rows = [...new Map(loaded.map((row) => [row.id, row])).values()];
  const view = ({ topic, createdAt, ...row }: CommentRow): Comment => {
    const found = unit.topics.find((t) => t.id === topic);
    return {
      ...row,
      topic: found ? { slug: found.slug, label: `${found.number} ${found.title}` } : null,
      when: ago(createdAt),
    };
  };
  return {
    threads: rows.slice(0, wanted).map(({ replies, ...row }) => ({
      ...view(row),
      // Resolving a mistake also posts the note as a team reply. The thread already shows the note.
      replies: replies.filter((r) => !(r.team && r.body === row.resolutionNote)).map(view),
    })),
    more: loaded.length > wanted,
  };
}
