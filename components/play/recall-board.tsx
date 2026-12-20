"use client";
import { useState } from "react";
import { RichText } from "@/components/learn/prose";
import type { ViewOf } from "@/lib/play/games";
import { useFocusOnMount } from "./use-focus";
import type { LiveProps } from "./match-board";
import { gameKeys, Piece } from "./piece";

/** A miss stays up longer, so there's time to read the right answer. */
const PAUSE = { right: 400, wrong: 1300 };

export function RecallBoard({ round, busy, play, finish }: { round: ViewOf<"recall"> } & LiveProps) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const first = useFocusOnMount<HTMLDivElement>();
  const question = round.questions[at]!;

  async function pick(choice: number) {
    setPicked(choice);
    const reply = await play(at, choice);
    if (!reply) return setPicked(null);
    setAnswer(reply.answer!);
    setStreak(reply.correct ? streak + 1 : 0);
    await new Promise((done) => setTimeout(done, reply.correct ? PAUSE.right : PAUSE.wrong));
    if (at + 1 === round.questions.length) return finish();
    setAt(at + 1);
    setPicked(null);
    setAnswer(null);
  }
  return (
    <div
      ref={first}
      tabIndex={-1}
      role="group"
      aria-label="Pick the term"
      onKeyDown={gameKeys}
      className="max-w-2xl outline-none"
    >
      <p aria-live="polite" className="text-20 flex min-h-28 items-center">
        <span>
          <RichText value={question.definition} />
        </span>
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {question.options.map((text, i) => (
          <li key={i} className="flex">
            <Piece
              data-key={i + 1}
              locked={busy || picked !== null}
              mark={answer === i ? "right" : answer !== null && picked === i ? "wrong" : undefined}
              aria-pressed={picked === i && answer === null}
              onClick={() => pick(i)}
            >
              <span aria-hidden className="num text-muted mr-3">
                {i + 1}
              </span>
              {text}
            </Piece>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="text-muted mt-4 min-h-6">
        {answer === null ? "" : answer === picked ? "Right." : `It was ${question.options[answer]}.`}{" "}
        {streak > 1 && (
          <>
            <span className="num text-text">{streak}</span> in a row.
          </>
        )}
      </p>
    </div>
  );
}
