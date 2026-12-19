"use client";
import { useSyncExternalStore } from "react";

const subscribe = (fn: () => void) => {
  addEventListener("online", fn);
  addEventListener("offline", fn);
  return () => {
    removeEventListener("online", fn);
    removeEventListener("offline", fn);
  };
};

export function Offline() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <p role="status" className="no-print bg-surface text-13 border-b px-4 py-2 text-center">
      You&apos;re offline. Reading still works; answers will save when you&apos;re back.
    </p>
  );
}
