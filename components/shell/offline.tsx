"use client";
import { usePathname } from "next/navigation";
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
  // A game says for itself what happens to the round.
  const playing = usePathname().includes("/play/");
  if (online) return null;
  return (
    <p role="status" className="no-print bg-surface text-13 border-b px-4 py-2 text-center">
      You&apos;re offline.{!playing && " Reading still works; answers will save when you're back."}
    </p>
  );
}
