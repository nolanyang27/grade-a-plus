"use client";
import { useState } from "react";
import type { Studier } from "@/lib/community/feed";

const FIRST = 5;

/** Five rows and your own, so the discussion is close by. One button shows the rest. */
export function Studiers({ rows, topics }: { rows: Studier[]; topics: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.filter((r, i) => i < FIRST || r.isMe);
  return (
    <>
      <ol className="mt-1 divide-y border-y">
        {shown.map((r) => (
          <li
            key={r.rank}
            className="grid grid-cols-[2rem_1fr_auto] items-baseline gap-x-3 gap-y-0.5 py-3 md:grid-cols-[2rem_1fr_5rem_10.5rem_9rem_5.5rem]"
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
                <span className="num">{r.proficient}</span> of <span className="num">{topics}</span>{" "}
                Proficient
              </span>
              <span className="md:text-right">{r.lastActive}</span>
            </span>
          </li>
        ))}
      </ol>
      {rows.length > shown.length || all ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="link text-muted mt-1 inline-flex min-h-11 items-center"
        >
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      ) : null}
    </>
  );
}
