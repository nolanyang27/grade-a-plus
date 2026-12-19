"use client";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ViewOf } from "@/lib/play/games";
import { useFocusOnMount } from "./use-focus";

export type PlacedProps = {
  busy: boolean;
  answer: number[];
  setAnswer: (answer: number[]) => void;
  finish: () => void;
};

export function OrderBoard({
  round,
  busy,
  answer,
  setAnswer,
  finish,
}: { round: ViewOf<"order"> } & PlacedProps) {
  const [dragged, setDragged] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  const first = useFocusOnMount<HTMLHeadingElement>();
  const list = useRef<HTMLOListElement>(null);
  const refocus = useRef<string>(null);
  const last = answer.length - 1;

  // Moving a row in the page drops focus from its buttons, so put it back.
  useEffect(() => {
    if (refocus.current)
      list.current?.querySelector<HTMLElement>(`[data-move="${refocus.current}"]`)?.focus();
    refocus.current = null;
  }, [answer]);

  function move(item: number, to: number) {
    const next = answer.filter((i) => i !== item);
    next.splice(to, 0, item);
    setAnswer(next);
    setSaid(`${round.items[item]}: now ${to + 1} of ${answer.length}.`);
  }
  function drag(e: PointerEvent) {
    if (dragged === null) return;
    const rows = [...list.current!.children].map((row) => row.getBoundingClientRect());
    const from = answer.indexOf(dragged);
    // Swap only once the pointer is past the middle of the next row, so rows of different heights don't flicker.
    const middle = (i: number) => rows[i]!.top + rows[i]!.height / 2;
    if (from > 0 && e.clientY < middle(from - 1)) move(dragged, from - 1);
    else if (from < last && e.clientY > middle(from + 1)) move(dragged, from + 1);
  }
  const button = (item: number, place: number, by: -1 | 1) => {
    const stop = busy || place + by < 0 || place + by > last;
    const id = `${item}:${by}`;
    return (
      <button
        type="button"
        data-move={id}
        aria-disabled={stop || undefined}
        aria-label={`Move ${by < 0 ? "up" : "down"}: ${round.items[item]}`}
        className="text-muted hover:text-text grid size-11 shrink-0 place-items-center aria-disabled:cursor-default aria-disabled:opacity-40"
        onClick={() => {
          if (stop) return;
          refocus.current = id;
          move(item, place + by);
        }}
      >
        {by < 0 ? (
          <ArrowUp size={18} strokeWidth={1.5} aria-hidden />
        ) : (
          <ArrowDown size={18} strokeWidth={1.5} aria-hidden />
        )}
      </button>
    );
  };
  return (
    <div className="max-w-2xl">
      <h2 ref={first} tabIndex={-1} className="text-17 mb-3 outline-none">
        {round.title}
      </h2>
      <ol
        ref={list}
        aria-label="Your order"
        onPointerMove={drag}
        onPointerUp={() => setDragged(null)}
        onPointerCancel={() => setDragged(null)}
        className="divide-y border-y"
      >
        {answer.map((item, place) => (
          <li key={item} className={`flex items-center gap-1 py-1 ${dragged === item ? "bg-surface" : ""}`}>
            <span
              aria-hidden
              data-grip
              onPointerDown={(e) => {
                if (busy) return;
                list.current!.setPointerCapture(e.pointerId);
                setDragged(item);
              }}
              className="text-muted hover:text-text flex h-11 w-11 shrink-0 cursor-grab touch-none items-center gap-1 select-none"
            >
              <GripVertical size={18} strokeWidth={1.5} />
              <span className="num">{place + 1}</span>
            </span>
            <span className="min-w-0 flex-1 py-1 break-words">{round.items[item]}</span>
            {button(item, place, -1)}
            {button(item, place, 1)}
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <button type="button" className="btn btn-primary mt-6" onClick={finish} disabled={busy}>
        Check my order
      </button>
    </div>
  );
}
