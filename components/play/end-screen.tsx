"use client";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { reviewMissed } from "@/app/actions/play";
import { RichText } from "@/components/learn/prose";
import { plural } from "@/lib/format";
import { NOT_SAVED } from "@/lib/messages";
import { GAMES, type GameId, type Result } from "@/lib/play/games";
import { useFocusOnMount } from "./use-focus";

function headline(game: GameId, r: Result) {
  if (game === "match") return `${r.correct} of ${r.total} matched, ${plural(r.misses, "miss", "misses")}`;
  if (game === "recall") return r.total ? `${r.correct} of ${r.total} right` : "You didn't answer any";
  return `${r.correct} of ${r.total} in the right ${game === "order" ? "order" : "place"}`;
}

function limitNote(limit: NonNullable<Result["limit"]>, title: string) {
  if (limit === "round") return "A round can give up to 100 XP, and you got all of it.";
  const all = limit === "game" ? `${title} gives in a day` : "you can earn on Bellcurve today";
  return `That's all the XP ${all}. You can keep playing, and your best still counts.`;
}

/** "1734-05-02" → "May 2, 1734". Anything else is already how people write it. */
function longDate(date: string) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  if (!m) return date;
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +(m[3] ?? 1))).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    ...(m[3] && { day: "numeric" }),
  });
}

export function EndScreen({
  game,
  session,
  result: r,
  back,
  busy,
  error,
  again,
}: {
  game: GameId;
  session: string;
  result: Result;
  back: string;
  busy: boolean;
  error: string;
  again: () => void;
}) {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const [saved, setSaved] = useState<"no" | "saving" | "yes">("no");
  const [problem, setProblem] = useState("");
  async function review() {
    setSaved("saving");
    setProblem("");
    const reply = await reviewMissed(session).catch(() => ({ error: NOT_SAVED }));
    setSaved("error" in reply ? "no" : "yes");
    if ("error" in reply) setProblem(reply.error);
  }
  const stats: [string, string | number][] = [
    ["Score", r.score],
    ["Best", r.best],
    ["XP", `+${r.xp}`],
  ];
  return (
    <div data-game className="max-w-2xl scroll-mt-(--below-header)">
      <p className="text-muted">{GAMES[game].title}</p>
      <h1 ref={heading} tabIndex={-1} className="text-28 outline-none">
        {headline(game, r)}
      </h1>
      <dl className="mt-5 flex gap-10">
        {stats.map(([name, value]) => (
          <div key={name}>
            <dt className="text-13 text-muted">{name}</dt>
            <dd className="num text-20">{value}</dd>
          </div>
        ))}
      </dl>
      {r.previousBest !== null && r.score > r.previousBest && (
        <p className="text-accent mt-3 font-semibold">That beats your old best of {r.previousBest}.</p>
      )}
      {r.limit && <p className="text-muted mt-3">{limitNote(r.limit, GAMES[game].title)}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={again} disabled={busy}>
          {busy ? "Starting" : "Play again"}
        </button>
        <Link href={back} className="btn btn-quiet">
          All games
        </Link>
      </div>
      <p role="alert">{error}</p>

      {r.order && (
        <section className="mt-10">
          <h2 className="text-17">The real order</h2>
          <ol className="mt-3 divide-y border-y">
            {r.order.map((step, i) => (
              <li key={i} className="flex items-start gap-3 py-3">
                <span aria-hidden className="num text-muted w-5 shrink-0">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 break-words">
                  {step.text}
                  <span className="text-13 text-muted block">
                    {[step.date && longDate(step.date), step.placed && `You had it at ${step.placed}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                {step.placed ? (
                  <X
                    size={18}
                    strokeWidth={1.5}
                    className="text-danger shrink-0"
                    role="img"
                    aria-label="Wrong"
                  />
                ) : (
                  <Check
                    size={18}
                    strokeWidth={1.5}
                    className="text-accent shrink-0"
                    role="img"
                    aria-label="Right"
                  />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {r.missed.length > 0 && (
        <section className="mt-10">
          <h2 className="text-17">You missed these</h2>
          <dl className="mt-3 divide-y border-y">
            {r.missed.map((m, i) => (
              <div key={i} className="py-3 sm:grid sm:grid-cols-[1fr_2fr] sm:gap-4">
                <dt className="font-semibold break-words">{m.answer}</dt>
                <dd className="break-words">
                  <RichText value={m.text} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {r.cards.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {saved === "yes" ? null : (
            <button type="button" className="btn" onClick={review} disabled={saved === "saving"}>
              Add to flashcard review
            </button>
          )}
          <p aria-live="polite" className="text-muted">
            {saved === "yes" ? (
              <>
                {plural(r.cards.length, "card")} due now.{" "}
                <Link href="/review?start=cards" className="link inline-flex min-h-11 items-center">
                  Review now
                </Link>
              </>
            ) : (
              problem || plural(r.cards.length, "card")
            )}
          </p>
        </div>
      )}
    </div>
  );
}
