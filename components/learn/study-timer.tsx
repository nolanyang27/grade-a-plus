"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { advance, BEAT, startClock, type StudyClock } from "@/lib/learning/study-clock";

/** The database ignores beats closer together than this, so a shorter stretch isn't worth sending. */
const SHORTEST = 25_000;
const INPUT = ["keydown", "pointerdown", "scroll", "touchstart"] as const;

/** Counts time only while the tab is visible and the student did something in the last minute. */
export function StudyTimer({ unit }: { unit: string }) {
  const [, , course, name, page = "learn"] = usePathname().split("/");
  // Review, mixed review, and the challenge mix units. Their time counts, but they aren't a place in the unit to come back to.
  const tab = `${course}.${name}` === unit ? page : null;
  const clock = useRef<StudyClock>(null);
  useEffect(() => {
    const studying = tab !== "community";
    const counting = () => studying && document.visibilityState === "visible";
    const move = (input = false) => {
      const now = Date.now();
      // A click that led here counts as an action. A page opened on its own doesn't.
      clock.current ??= startClock(now, counting(), navigator.userActivation?.hasBeenActive ?? true);
      return (clock.current = advance(clock.current, now, { input, counting: counting() }));
    };
    const send = (beat: boolean) =>
      navigator.onLine &&
      navigator.sendBeacon(
        "/api/heartbeat",
        new Blob([JSON.stringify({ unit, tab, beat })], { type: "application/json" }),
      );
    // Offline, the beat stays banked and goes out on the first tick after the connection is back.
    const beat = (least: number) => {
      const now = move();
      if (studying && now.banked >= least && send(true)) now.banked = 0;
    };

    move();
    send(false);
    const timer = setInterval(() => beat(BEAT), 1000);
    const touch = () => void move(true);
    const look = () => beat(document.visibilityState === "hidden" ? SHORTEST : BEAT);
    for (const e of INPUT) addEventListener(e, touch, { passive: true, capture: true });
    document.addEventListener("visibilitychange", look);
    return () => {
      beat(SHORTEST);
      clearInterval(timer);
      for (const e of INPUT) removeEventListener(e, touch, { capture: true });
      document.removeEventListener("visibilitychange", look);
    };
  }, [unit, tab]);
  return null;
}
