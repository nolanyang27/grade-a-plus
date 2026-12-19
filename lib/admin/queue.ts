export type QueueComment = {
  id: number;
  body: string;
  kind: "question" | "mistake" | "tip" | "general";
  status: "visible" | "hidden" | "deleted";
  unit_id: string;
  topic_id: string | null;
  parent_id: number | null;
  /** The comment a reply answers, for context. */
  parent?: { id: number; body: string; status: QueueComment["status"]; author: { nickname: string } | null };
  created_at: string;
  author: { id: string; nickname: string; muted_until: string | null } | null;
};
export type MistakeRow = {
  id: number;
  target_id: string;
  kind: "wrong" | "typo" | "confusing" | "broken" | "other";
  message: string | null;
  created_at: string;
  reporter: { nickname: string } | null;
  comment: QueueComment | null;
};
export type CommentReportRow = {
  reason: "mean" | "inappropriate" | "spam" | "cheating" | "other";
  note: string | null;
  created_at: string;
  comment: QueueComment;
};
export type QueueItem = {
  key: string;
  at: string;
  mistake: MistakeRow | null;
  comment: QueueComment | null;
  reports: { reason: CommentReportRow["reason"]; note: string | null }[];
};

/** One item per thing to look at, oldest first. A "Possible mistake" comment that was also reported is one item. */
export function buildQueue(mistakes: MistakeRow[], reports: CommentReportRow[]): QueueItem[] {
  const items: QueueItem[] = mistakes.map((m) => ({
    key: `report-${m.id}`,
    at: m.created_at,
    mistake: m,
    comment: m.comment,
    reports: [],
  }));
  for (const r of reports) {
    let item = items.find((i) => i.comment?.id === r.comment.id);
    if (!item) {
      item = {
        key: `reported-${r.comment.id}`,
        at: r.created_at,
        mistake: null,
        comment: r.comment,
        reports: [],
      };
      items.push(item);
    }
    item.reports.push({ reason: r.reason, note: r.note });
    if (Date.parse(r.created_at) < Date.parse(item.at)) item.at = r.created_at;
  }
  return items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export const KINDS = {
  wrong: "A fact or answer is wrong",
  typo: "Typo",
  confusing: "It's confusing",
  broken: "Something is broken",
  other: "Something else",
};

const REASONS = {
  mean: "Mean or harassing",
  inappropriate: "Inappropriate",
  spam: "Spam",
  cheating: "Cheating or test answers",
  other: "Other",
};
/** "Spam (2), Other (1)", most common first. */
export function reasonSummary(reports: Pick<CommentReportRow, "reason">[]): string {
  const counts = new Map<string, number>();
  for (const { reason } of reports) counts.set(REASONS[reason], (counts.get(REASONS[reason]) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, n]) => `${reason} (${n})`)
    .join(", ");
}
