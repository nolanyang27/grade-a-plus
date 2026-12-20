"use client";
import { useState } from "react";
import { RichText } from "@/components/learn/prose";
import type { ViewOf } from "@/lib/play/games";
import { useFocusOnMount } from "./use-focus";
import { gameKeys, Piece } from "./piece";

type Play = (a: number, b: number) => Promise<{ correct: boolean; answer?: number } | null>;
export type LiveProps = { busy: boolean; play: Play; finish: () => void };

export function MatchBoard({ round, busy, play, finish }: { round: ViewOf<"match"> } & LiveProps) {
  const [term, setTerm] = useState<number | null>(null);
  const [definition, setDefinition] = useState<number | null>(null);
  const [matched, setMatched] = useState<{ a: number; b: number }[]>([]);
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);
  const [said, setSaid] = useState("Pick a term and the definition that goes with it.");
  const first = useFocusOnMount<HTMLDivElement>();
  const locked = busy || checking;

  async function pick(a: number | null, b: number | null) {
    setTerm(a);
    setDefinition(b);
    if (a === null || b === null) return;
    setChecking(true);
    const reply = await play(a, b);
    if (reply?.correct) {
      const now = [...matched, { a, b }];
      setMatched(now);
      const left = round.terms.length - now.length;
      setSaid(left ? `That's ${round.terms[a]}. ${left} left.` : "All matched.");
      if (!left) return finish();
    } else if (reply) {
      setWrong(true);
      setSaid(`Not a match. ${round.terms[a]} is something else.`);
      await new Promise((done) => setTimeout(done, 700));
      setWrong(false);
    }
    setTerm(null);
    setDefinition(null);
    setChecking(false);
  }
  const look = (done: boolean, picked: boolean) => ({
    mark: done ? ("right" as const) : picked && wrong ? ("wrong" as const) : undefined,
    locked: locked || done,
    "aria-pressed": picked && !done,
  });
  return (
    <div
      ref={first}
      tabIndex={-1}
      role="group"
      aria-label="Match"
      onKeyDown={gameKeys}
      className="outline-none"
    >
      <p aria-live="polite" className="text-muted min-h-11">
        {said}
      </p>
      <div className="grid gap-6 md:grid-cols-[2fr_3fr]">
        <section aria-label="Terms">
          <h2 className="text-15 mb-2">Terms</h2>
          <ul className="text-13 sm:text-15 grid grid-cols-2 gap-2 md:grid-cols-1">
            {round.terms.map((text, i) => (
              <li key={i} className="flex">
                <Piece
                  {...look(
                    matched.some((m) => m.a === i),
                    term === i,
                  )}
                  onClick={() => pick(term === i ? null : i, definition)}
                >
                  {text}
                </Piece>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Definitions">
          <h2 className="text-15 mb-2">Definitions</h2>
          <ul className="text-13 sm:text-15 grid gap-2">
            {round.definitions.map((text, i) => (
              <li key={i} className="flex">
                <Piece
                  {...look(
                    matched.some((m) => m.b === i),
                    definition === i,
                  )}
                  onClick={() => pick(term, definition === i ? null : i)}
                >
                  <span>
                    <RichText value={text} />
                  </span>
                </Piece>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
