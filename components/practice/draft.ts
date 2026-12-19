import { useSyncExternalStore } from "react";
import { ANSWER } from "@/lib/drafts";
import type { QuizView } from "@/lib/practice/types";

// What a student has typed but not handed in yet, so a refresh or a closed tab doesn't lose it. Only their own words
// are kept here, and only until the answer is handed in or the quiz ends.
/** A quiz closes a day after it starts, so anything older can't be used. */
const KEEP = 24 * 3600 * 1000;
const typed = new Map<string, string>();
const listeners = new Set<() => void>();

const keyOf = (session: string, question: string) => `${ANSWER}${session}:${question}`;
function read(key: string): { text: string; at: number } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    return typeof saved?.text === "string" && typeof saved.at === "number" ? saved : null;
  } catch {
    return null;
  }
}
function current(key: string): string {
  if (!typed.has(key)) typed.set(key, read(key)?.text ?? "");
  return typed.get(key)!;
}

export function useDraft(session: string, question: string): [string, (text: string) => void] {
  const key = keyOf(session, question);
  const text = useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => current(key),
    () => "",
  );
  const set = (next: string) => {
    typed.set(key, next);
    try {
      if (next) localStorage.setItem(key, JSON.stringify({ text: next, at: Date.now() }));
      else localStorage.removeItem(key);
    } catch {
      // Storage is full or turned off. The answer still works in this tab.
    }
    for (const changed of listeners) changed();
  };
  return [text, set];
}

/** Clears what this quiz no longer needs, and anything left over from a quiz that has closed. */
export function forgetDrafts(view: QuizView, over: boolean) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(ANSWER)) continue;
      const mine = key.startsWith(keyOf(view.id, ""));
      const question = key.slice(keyOf(view.id, "").length);
      const done = mine && (over || !!view.answers[question] || !!view.guides[question]);
      if (done || Date.now() - (read(key)?.at ?? 0) > KEEP) localStorage.removeItem(key);
    }
  } catch {
    // No storage, so nothing to clear.
  }
}
