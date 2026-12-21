import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { Course } from "@/lib/content/types";
import { daysToMonday, mondayOf, pacificToday, plural } from "@/lib/format";
import { pickWeekly, WEEKLY } from "@/lib/practice/choose";
import { XP } from "@/lib/practice/outcome";
import type { HomeState } from "@/lib/state";

const PIECES = Array.from({ length: WEEKLY }, (_, i) => i);
const KINDS = ["squares", "circles", "rings"] as const;

/** Where each piece goes. The movement is in globals.css. */
const place: Record<(typeof KINDS)[number], (i: number) => Record<`--${string}`, string>> = {
  squares: (i) => ({ "--size": `${16 + i * 24}px`, "--turn": `${i * 10}deg` }),
  circles: (i) => ({ "--size": "96px", "--x": `${(i - (WEEKLY - 1) / 2) * 2}rem` }),
  rings: (i) => ({
    "--size": `${28 + i * 28}px`,
    "--turn": `${(i * 137) % 360}deg`,
    "--time": `${14 + i * 3}s`,
    "--way": i % 2 ? "reverse" : "normal",
  }),
};

/** Ten moving pieces, one per question. Once the challenge is done, only as many as they got right stay bright. */
function Art({ kind, bright }: { kind: (typeof KINDS)[number]; bright: number }) {
  return (
    <div aria-hidden className="bg-text text-bg dark:bg-surface dark:text-text relative h-40 overflow-hidden">
      {PIECES.map((i) => (
        <span
          key={i}
          className={`weekly-piece weekly-${kind} ${i < bright ? "" : "opacity-30"}`}
          style={place[kind](i) as CSSProperties}
        />
      ))}
    </div>
  );
}

export function WeeklyChallenge({ courses, state }: { courses: Course[]; state: HomeState }) {
  const today = pacificToday();
  const monday = mondayOf(today);
  const week = Math.floor(Date.parse(monday) / (7 * 86_400_000));
  const open = courses.flatMap((course) => {
    const questions = pickWeekly(
      course.id,
      course.units.flatMap((u) => u.questions),
      monday,
    );
    if (questions.length < WEEKLY) return [];
    return { course, mine: state.weekly.find((w) => w.ref === `${course.id}:${monday}`) };
  });
  // Students pick one course a week. Once they start it, the others go away until Monday.
  const picked = open.filter((c) => c.mine);
  const cards = picked.length ? picked : open;
  if (!cards.length) return null;
  const left = `${plural(daysToMonday(today), "day")} left`;
  return (
    <section aria-labelledby="weekly" className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="weekly" className="text-20">
          Weekly challenge
        </h2>
        <p className="text-muted">
          {cards.every((c) => c.mine?.done)
            ? "New questions Monday"
            : !picked.length && cards.length > 1
              ? `Pick one · ${left}`
              : left}
        </p>
      </div>
      <ul className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4">
        {cards.map(({ course, mine }, i) => (
          <li
            key={course.id}
            className="press rounded-card hover:border-text relative overflow-hidden border"
          >
            {/* A different one each Monday, and never the same one on two cards side by side. */}
            <Art kind={KINDS[(week + i) % KINDS.length]!} bright={mine?.done ? (mine.score ?? 0) : WEEKLY} />
            <div className="flex items-center gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-17 leading-snug">
                  <Link href={`/c/${course.id}/weekly`} className="after:absolute after:inset-0">
                    {course.title}
                  </Link>
                </h3>
                <p className="text-muted mt-0.5">
                  {!mine
                    ? `${plural(WEEKLY, "question")}, ${XP.weekly} XP each`
                    : mine.done
                      ? `${mine.score} of ${mine.total}`
                      : "Not finished"}
                </p>
              </div>
              <ChevronRight size={20} strokeWidth={1.5} aria-hidden className="text-muted shrink-0" />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
