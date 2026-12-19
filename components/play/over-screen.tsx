"use client";
import Link from "next/link";
import { useFocusOnMount } from "./use-focus";
import { useOnline } from "./use-online";

/** Why a round ended without a score. */
export type Over = "offline" | "away" | "late";
const WHY: Record<Over, [title: string, text: string]> = {
  offline: ["You're offline", "This round can't go on offline, and it won't count."],
  away: [
    "Time ran out while you were away",
    "The clock keeps running when you leave a round, so this one doesn't count. Want another?",
  ],
  late: ["Time ran out", "That reached us too late, so this round doesn't count. Want another?"],
};

export function OverScreen({
  why,
  back,
  busy,
  error,
  again,
}: {
  why: Over;
  back: string;
  busy: boolean;
  error: string;
  again: () => void;
}) {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const online = useOnline();
  const [title, text] = WHY[why];
  return (
    <div data-game className="max-w-xl scroll-mt-(--below-header)">
      <h1 ref={heading} tabIndex={-1} className="text-28 outline-none">
        {why === "offline" && online ? "You're back online" : title}
      </h1>
      <p className="text-17 mt-3">{text}</p>
      <p aria-live="polite" className="text-muted mt-1">
        {online ? "" : "You can start a new one when you're back online."}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={again} disabled={busy || !online}>
          {busy ? "Starting" : "Start a new round"}
        </button>
        <Link href={back} className="btn btn-quiet">
          All games
        </Link>
      </div>
      <p role="alert" className="mt-4">
        {error}
      </p>
    </div>
  );
}
