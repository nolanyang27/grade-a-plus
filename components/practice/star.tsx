"use client";
import { Star } from "lucide-react";
import { useState } from "react";
import { setStar } from "@/app/actions/stars";
import { useToast } from "@/components/ui/toast";
import { send } from "./send";

/** The stars on one screen. A star that doesn't save goes back to how it was. */
export function useStars(kind: "card" | "question", saved: string[], onSignedOut?: () => void) {
  const [on, setOn] = useState(() => new Set(saved));
  const toast = useToast();
  const set = (id: string, starred: boolean) =>
    setOn((all) => {
      const next = new Set(all);
      if (starred) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggle = (id: string) => {
    const starred = !on.has(id);
    set(id, starred);
    void send(() => setStar({ kind, id, on: starred })).then((result) => {
      if (!("error" in result)) return;
      set(id, !starred);
      if ("signedOut" in result && onSignedOut) onSignedOut();
      else toast(result.error);
    });
  };
  return { has: (id: string) => on.has(id), toggle };
}

export function StarButton({
  on,
  onClick,
  className = "",
}: {
  on: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label="Star"
      aria-pressed={on}
      title={on ? "Take the star off" : "Star it to come back to"}
      onClick={onClick}
      className={`rounded-btn grid size-11 shrink-0 place-items-center ${on ? "" : "text-muted hover:text-text"} ${className}`}
    >
      <Star size={20} strokeWidth={1.5} aria-hidden fill={on ? "currentColor" : "none"} />
    </button>
  );
}
