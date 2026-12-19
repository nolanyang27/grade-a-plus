"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ViewOf } from "@/lib/play/games";
import { useFocusOnMount } from "./use-focus";
import type { PlacedProps } from "./order-board";
import { gameKeys, Piece } from "./piece";

const COLUMNS = ["", "", "sm:grid-cols-2", "sm:grid-cols-3"];

export function SortBoard({
  round,
  busy,
  answer,
  setAnswer,
  finish,
}: { round: ViewOf<"sort"> } & PlacedProps) {
  const [held, setHeld] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const first = useFocusOnMount<HTMLDivElement>();
  const check = useRef<HTMLButtonElement>(null);
  const current = held ?? answer.indexOf(-1);
  const done = current === -1;
  const columns = COLUMNS[round.buckets.length];

  useEffect(() => {
    if (done) check.current?.focus();
  }, [done]);

  function place(bucket: number) {
    if (done || busy) return;
    setAnswer(answer.map((b, i) => (i === current ? bucket : b)));
    setHeld(null);
  }
  function pickUp(item: number) {
    setAnswer(answer.map((b, i) => (i === item ? -1 : b)));
    setHeld(item);
    first.current?.focus();
  }
  const bucketAt = (e: PointerEvent) => {
    const el = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((x) => x.closest<HTMLElement>("[data-bucket]"))
      .find(Boolean);
    return el ? Number(el.dataset.bucket) : null;
  };
  const release = () => {
    setDrag(null);
    setOver(null);
  };
  return (
    <div
      ref={first}
      tabIndex={-1}
      role="group"
      aria-labelledby="sort-title"
      onKeyDown={gameKeys}
      className="outline-none"
    >
      <h2 id="sort-title" className="text-17">
        {round.title}
      </h2>
      <p className="text-muted mt-1">Drag the item, or pick its category.</p>
      <div aria-live="polite" aria-atomic className="mt-4 min-h-28">
        {done ? (
          <p className="flex min-h-24 items-center">
            All {answer.length} placed. Pick one below to move it, or check your answers.
          </p>
        ) : (
          <div
            onPointerDown={(e) => {
              if (busy) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
            }}
            onPointerMove={(e) => {
              if (!drag) return;
              setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y });
              setOver(bucketAt(e));
            }}
            onPointerUp={(e) => {
              const bucket = drag && bucketAt(e);
              release();
              if (bucket !== null) place(bucket);
            }}
            onPointerCancel={release}
            style={drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
            className={`rounded-card bg-bg relative flex min-h-24 cursor-grab touch-none flex-col justify-center border px-4 py-3 select-none ${drag ? "shadow-float z-10" : ""}`}
          >
            <p className="text-20">{round.items[current]}</p>
            <p className="text-13 text-muted mt-1">
              <span className="num">{answer.filter((b) => b === -1).length}</span> left to place
            </p>
          </div>
        )}
      </div>
      <ul aria-label="Categories" className={`mt-3 grid gap-2 ${columns}`}>
        {round.buckets.map((name, b) => (
          <li key={b} data-bucket={b} className="flex">
            <Piece
              data-key={b + 1}
              locked={busy || done}
              onClick={() => place(b)}
              className={`min-h-14 font-semibold ${over === b ? "border-text bg-surface" : ""}`}
            >
              <span aria-hidden className="num text-muted mr-3 font-normal">
                {b + 1}
              </span>
              {name}
            </Piece>
          </li>
        ))}
      </ul>
      <div className={`mt-4 grid gap-x-2 gap-y-4 ${columns}`}>
        {round.buckets.map((name, b) => {
          const items = answer.flatMap((x, i) => (x === b ? [i] : []));
          return (
            <section key={b} data-bucket={b} aria-label={`In ${name}`}>
              {items.length > 0 && (
                <>
                  <h3 className="text-13 text-muted sm:sr-only">{name}</h3>
                  <ul className="divide-y">
                    {items.map((i) => (
                      <li key={i}>
                        <button
                          type="button"
                          aria-label={`Move ${round.items[i]}`}
                          aria-disabled={busy || undefined}
                          onClick={() => !busy && pickUp(i)}
                          className="hover:text-accent min-h-11 w-full px-3 py-2 text-left break-words"
                        >
                          {round.items[i]}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          );
        })}
      </div>
      <button
        ref={check}
        type="button"
        className="btn btn-primary mt-6"
        onClick={finish}
        disabled={busy || !done}
      >
        Check my answers
      </button>
    </div>
  );
}
