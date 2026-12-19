"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { boardUrl, type Board } from "@/lib/board";

type Option = { id: string; name: string };

export function BoardControls({
  board,
  courses,
  groups,
}: {
  board: Board;
  courses: Option[];
  groups: Option[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [scope, setScope] = useOptimistic(
    board.course ? `course:${board.course}` : board.group ? `group:${board.group}` : "",
  );
  return (
    <div className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <nav aria-label="Time period" className="flex gap-6 border-b">
        {(["week", "all"] as const).map((period) => (
          <Link
            key={period}
            href={boardUrl({ ...board, period })}
            scroll={false}
            aria-current={board.period === period ? "page" : undefined}
            className="text-muted hover:text-text aria-[current]:border-accent aria-[current]:text-text -mb-px flex h-11 items-center border-b-2 border-transparent aria-[current]:font-semibold"
          >
            {period === "week" ? "This week" : "All time"}
          </Link>
        ))}
      </nav>
      <label className="flex w-full items-center gap-3 sm:w-auto">
        <span className="text-muted">Show</span>
        <select
          className="field sm:w-64"
          value={scope}
          aria-busy={pending}
          onChange={(e) => {
            const next = e.target.value;
            const [kind, id] = next.split(":");
            start(() => {
              setScope(next);
              router.push(boardUrl({ period: board.period, ...(kind && { [kind]: id }) }), { scroll: false });
            });
          }}
        >
          <option value="">Everyone</option>
          {courses.length > 0 && (
            <optgroup label="Courses">
              {courses.map((c) => (
                <option key={c.id} value={`course:${c.id}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          )}
          {groups.length > 0 && (
            <optgroup label="My groups">
              {groups.map((g) => (
                <option key={g.id} value={`group:${g.id}`}>
                  {g.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
    </div>
  );
}
