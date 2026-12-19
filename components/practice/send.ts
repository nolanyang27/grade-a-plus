import { NOT_SAVED } from "@/lib/messages";

/**
 * Calls the server. With no connection, waits and tries again once it's back. Safe because the server saves each
 * answer and each card rating only once.
 */
export async function send<T>(call: () => Promise<T>, onWait?: () => void): Promise<T | { error: string }> {
  for (;;) {
    try {
      return await call();
    } catch {
      if (navigator.onLine) return { error: NOT_SAVED };
      onWait?.();
      await new Promise((back) => addEventListener("online", back, { once: true }));
    }
  }
}

/** True when a key press belongs to whatever has focus, not to the quiz shortcuts. */
export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target instanceof HTMLElement ? e.target : null;
  return (
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    !!document.querySelector("dialog[open]") ||
    !!el?.matches("textarea, select, input:not([type=radio], [type=checkbox])")
  );
}
export const isControl = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && !!e.target.closest("a, button, summary");
