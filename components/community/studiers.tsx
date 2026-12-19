import type { Studier } from "@/lib/community/feed";

/** The top 25. A student further down than that gets their own row after a thicker line. */
export function Studiers({ rows, topics }: { rows: Studier[]; topics: number }) {
  return (
    <ol className="mt-1 divide-y border-y">
      {rows.map((r, i) => (
        <li
          key={r.rank}
          value={r.rank}
          className={`grid list-none grid-cols-[2rem_1fr_auto] items-baseline gap-x-3 gap-y-0.5 py-3 md:grid-cols-[2rem_1fr_5rem_10.5rem_9rem_5.5rem] ${
            r.isMe && r.rank > i + 1 ? "border-t-2" : ""
          }`}
        >
          <span className="num text-muted">{r.rank}</span>
          <span className="min-w-0 font-semibold break-words">
            {r.nickname}
            {r.isMe && <span className="text-muted font-normal"> (you)</span>}
          </span>
          <span className="num md:text-right">{r.time}</span>
          <span className="text-13 md:text-15 text-muted col-start-2 col-end-4 flex flex-wrap gap-x-3 md:contents">
            <span className="md:text-right">
              <span className="num">+{r.week}</span> this week
            </span>
            <span className="md:text-right">
              <span className="num">{r.proficient}</span> of <span className="num">{topics}</span> Proficient
            </span>
            <span className="md:text-right">{r.lastActive}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
