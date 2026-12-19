import { NOT_SAVED, SIGNED_OUT } from "@/lib/messages";

export type Problem = { error: string; signedOut?: true };
const signedOut: Problem = {
  error: "You're signed out. Sign in to pick up where you left off.",
  signedOut: true,
};
const RETRY_AFTER = [1000, 3000];

/** A signed-out request is redirected before it reaches the action, so a failed call can't say so itself. */
const sessionEnded = () =>
  fetch("/api/heartbeat", { method: "POST", body: "{}" }).then(
    (r) => r.status === 401,
    () => false,
  );

/**
 * Calls the server. With no connection, waits and tries again once it's back, and gives a shaky one two more tries.
 * Safe because the server saves each answer and each card rating only once.
 */
export async function send<T extends object>(
  call: () => Promise<T>,
  onWait?: () => void,
): Promise<T | Problem> {
  for (let tries = 0; ;) {
    try {
      const result = await call();
      return "error" in result && result.error === SIGNED_OUT ? signedOut : result;
    } catch (problem) {
      if (!navigator.onLine) {
        onWait?.();
        await new Promise((back) => addEventListener("online", back, { once: true }));
        continue;
      }
      if (await sessionEnded()) return signedOut;
      // The browser throws a TypeError when a request never got through. Anything else came from the server.
      const wait = problem instanceof TypeError ? RETRY_AFTER[tries++] : undefined;
      if (wait === undefined) return { error: NOT_SAVED };
      await new Promise((done) => setTimeout(done, wait));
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
    !!el?.matches("textarea, select, input:not([type=radio])")
  );
}
export const isControl = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && !!e.target.closest("a, button, summary");
