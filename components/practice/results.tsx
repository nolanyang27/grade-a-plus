import Link from "next/link";
import { useEffect, useRef } from "react";
import { RichText } from "@/components/learn/prose";
import { MasteryIcon } from "@/components/ui/mastery";
import { levelChange, summary } from "@/lib/practice/summary";
import type { QuizView, Results } from "@/lib/practice/types";
import { Answered } from "./question";
import { StarButton, type useStars } from "./star";

export function ResultsScreen({
  view,
  results,
  fresh,
  back,
  again,
  stars,
}: {
  view: QuizView;
  results: Results;
  fresh: boolean;
  back: { href: string; label: string };
  again: string | null;
  stars: ReturnType<typeof useStars>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (fresh) heading.current?.focus();
  }, [fresh]);
  const missed = view.items.filter((q) => view.answers[q.id] && !view.answers[q.id]!.correct);
  return (
    <>
      <h1 className="text-muted">{view.title}</h1>
      <h2 ref={heading} tabIndex={-1} className="text-40 mt-2 scroll-mt-(--below-header) outline-none">
        {view.closed ? (
          "Quiz closed"
        ) : results.total ? (
          <>
            <span className="num">{results.correct}</span> of <span className="num">{results.total}</span>
          </>
        ) : (
          "Done"
        )}
      </h2>
      <p className="text-17 mt-2">{summary(view, results)}</p>
      {view.closed && results.total > 0 && (
        <p className="text-muted mt-1">
          <span className="num text-text">{results.correct}</span> of{" "}
          <span className="num text-text">{results.total}</span> graded{" "}
          {results.total === 1 ? "answer was" : "answers were"} right.
        </p>
      )}
      {results.xp > 0 && (
        <p className="text-muted mt-1">
          <span className="num text-text">+{results.xp}</span> XP
        </p>
      )}

      {results.levels.length > 0 && (
        <section className="mt-8">
          <h3 className="text-17">Topics</h3>
          <ul className="mt-2 divide-y border-y">
            {results.levels.map(({ topic, from, to }) => {
              const { text, up } = levelChange(from, to);
              return (
                <li key={topic} className="flex flex-wrap items-center gap-x-3 py-3">
                  <span className={`flex ${fresh && from !== to ? "rise" : ""}`}>
                    <MasteryIcon level={to} />
                  </span>
                  <span className="min-w-0 flex-1">{topic}</span>
                  <span className={up ? "font-semibold" : "text-muted"}>{text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {missed.length > 0 && (
        <section className="mt-8">
          <h3 className="text-17">Look these over</h3>
          <ul className="mt-2 divide-y border-y">
            {missed.map((q) => (
              <li key={q.id} className="flex items-start gap-2">
                <details className="min-w-0 flex-1">
                  <summary className="min-h-11 py-3">
                    <RichText value={q.prompt} />
                  </summary>
                  <div className="pt-1 pb-4">
                    <Answered q={q} f={view.answers[q.id]!} />
                  </div>
                </details>
                <StarButton on={stars.has(q.id)} onClick={() => stars.toggle(q.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-3">
        {again && (
          <Link href={again} className="btn btn-primary">
            {view.closed ? "Start a new quiz" : view.kind === "ultra" ? "Try again" : "Practice again"}
          </Link>
        )}
        <Link href={back.href} className={again ? "btn" : "btn btn-primary"}>
          {back.label}
        </Link>
      </div>
    </>
  );
}
