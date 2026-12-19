"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const BEAT = 30_000;
const IDLE = 60_000;

/** Counts time only while the tab is visible and the student did something in the last minute. */
export function StudyTimer({ unit }: { unit: string }) {
  const path = usePathname();
  const tab = path.split("/")[4] ?? "learn";
  const counts = tab !== "community";
  useEffect(() => {
    let lastInput = Date.now();
    let activeSince = Date.now();
    const touch = () => {
      if (Date.now() - lastInput > IDLE) activeSince = Date.now();
      lastInput = Date.now();
    };
    const active = () => counts && document.visibilityState === "visible" && Date.now() - lastInput < IDLE;
    const send = (beat: boolean) => {
      const body = new Blob([JSON.stringify({ unit, tab, beat })], { type: "application/json" });
      if (navigator.onLine) navigator.sendBeacon("/api/heartbeat", body);
    };
    send(false);
    const timer = setInterval(() => {
      if (active()) send(true);
      else activeSince = Date.now();
    }, BEAT);
    const leave = () => {
      if (
        document.visibilityState === "hidden" &&
        counts &&
        Date.now() - activeSince >= 25_000 &&
        Date.now() - lastInput < IDLE
      )
        send(true);
      activeSince = Date.now();
    };
    const events = ["keydown", "pointerdown", "scroll", "touchstart"] as const;
    for (const e of events) addEventListener(e, touch, { passive: true, capture: true });
    document.addEventListener("visibilitychange", leave);
    return () => {
      clearInterval(timer);
      for (const e of events) removeEventListener(e, touch, { capture: true });
      document.removeEventListener("visibilitychange", leave);
    };
  }, [unit, tab, counts]);
  return null;
}
