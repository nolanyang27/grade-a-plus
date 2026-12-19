import Link from "next/link";
import { useEffect, useRef } from "react";
import { RichText } from "@/components/learn/prose";
import { MasteryIcon } from "@/components/ui/mastery";
import { LEVEL_LABEL, rank } from "@/lib/learning/mastery";
import type { QuizView, Results } from "@/lib/practice/types";
import { Answered } from "./question";

/** "You missed one on The River Compact, so it's in your review list." */
function summary(view: QuizView, results: Results): string {
  const { correct, total } = results;
  const written = view.items.filter((q) => q.kind === "frq").length;
  if (!total) return "You scored this one yourself, so there's no grade.";
  const missed = view.items.filter(
    (q) => q.kind !== "frq" && view.answers[q.id] && !view.answers[q.id]!.correct,
  );
  const note = written ? " Written answers aren't counted in the score." : "";
  if (view.kind === "mistakes")
    return correct === total
      ? "All of them are off your review list."
      : `${correct ? `${correct === 1 ? "One is" : `${correct} are`} off your review list. ` : ""}${total - correct === 1 ? "One stays" : `${total - correct} stay`} on it for next time.`;
  if (!missed.length) return `Nothing missed.${note}`;
  const topics = [...new Set(missed.map((q) => view.answers[q.id]!.topic.label.replace(/^\S+ /, "")))];
  const on = topics.length === 1 ? ` on ${topics[0]}` : "";
  return `You missed ${missed.length === 1 ? "one" : missed.length}${on}, so ${missed.length === 1 ? "it's" : "they're"} in your review list.${note}`;
}

export function ResultsScreen({
  view,
  results,
  fresh,
  back,
  again,
}: {
  view: QuizView;
  results: Results;
  fresh: boolean;
  back: { href: string; label: string };
  again: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (fresh) heading.current?.focus();
  }, [fresh]);
  const missed = view.items.filter((q) => view.answers[q.id] && !view.answers[q.id]!.correct);
  return (
    <>
      <h1 className="text-muted">{view.title}</h1>
      <h2 ref={heading} tabIndex={-1} className="text-40 mt-2 scroll-mt-24 outline-none">
        {results.total ? (
          <>
            <span className="num">{results.correct}</span> of <span className="num">{results.total}</span>
          </>
        ) : (
          "Done"
        )}
      </h2>
      <p className="text-17 mt-2">{summary(view, results)}</p>
      {results.xp > 0 && (
        <p className="text-muted mt-1">
          <span className="num text-text">+{results.xp}</span> XP
        </p>
      )}

      {results.levels.length > 0 && (
        <section className="mt-8">
          <h3 className="text-17">Topics</h3>
          <ul className="mt-2 divide-y border-y">
            {results.levels.map(({ topic, from, to }) => (
              <li key={topic} className="flex flex-wrap items-center gap-x-3 py-3">
                <span className={`flex ${fresh && from !== to ? "rise" : ""}`}>
                  <MasteryIcon level={to} />
                </span>
                <span className="min-w-0 flex-1">{topic}</span>
                <span className={rank(to) > rank(from) ? "font-semibold" : "text-muted"}>
                  {from === to
                    ? `Still ${LEVEL_LABEL[to]}`
                    : `${rank(to) > rank(from) ? "Up" : "Down"} to ${LEVEL_LABEL[to]}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {missed.length > 0 && (
        <section className="mt-8">
          <h3 className="text-17">Look these over</h3>
          <ul className="mt-2 divide-y border-y">
            {missed.map((q) => (
              <li key={q.id}>
                <details>
                  <summary className="min-h-11 py-3">
                    <RichText value={q.prompt} />
                  </summary>
                  <div className="pt-1 pb-4">
                    <Answered q={q} f={view.answers[q.id]!} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href={again} className="btn btn-primary">
          Practice again
        </Link>
        <Link href={back.href} className="btn">
          {back.label}
        </Link>
      </div>
    </>
  );
}
