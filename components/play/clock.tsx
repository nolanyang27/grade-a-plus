"use client";
import { useEffect, useEffectEvent, useState } from "react";

const CALLOUTS = [60, 30, 10];
const spoken = (left: number) => (left === 60 ? "1 minute left." : `${left} seconds left.`);

/** Counts down. Screen readers hear it three times at most, not every second. `quiet` hides it until the last minute. */
export function Clock({ seconds, quiet, onEnd }: { seconds: number; quiet: boolean; onEnd: () => void }) {
  const [left, setLeft] = useState(seconds);
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    const started = performance.now();
    const startedOn = Date.now();
    const timer = setInterval(() => {
      // Some devices stop performance.now() while they sleep. The server's clock doesn't stop, so use whichever is further.
      const passed = Math.max(performance.now() - started, Date.now() - startedOn);
      const now = Math.max(0, Math.ceil(seconds - passed / 1000));
      setLeft(now);
      if (now > 0) return;
      clearInterval(timer);
      end();
    }, 200);
    return () => clearInterval(timer);
  }, [seconds]);
  const callout = CALLOUTS.findLast((c) => c < seconds && left <= c);
  return (
    <>
      <p role="timer" aria-live="off" className="num text-20" hidden={quiet && left > 60}>
        <span className="sr-only">Time left: </span>
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </p>
      <p aria-live="polite" className="sr-only">
        {callout && left > 0 ? spoken(callout) : ""}
      </p>
    </>
  );
}
