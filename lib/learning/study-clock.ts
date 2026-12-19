/** One heartbeat's worth of study time. */
export const BEAT = 30_000;
/** Studying means a key, click, scroll, or touch within this long. */
export const IDLE = 60_000;

export type StudyClock = { at: number; lastInput: number; counting: boolean; banked: number };

export const startClock = (now: number, counting: boolean, active: boolean): StudyClock => ({
  at: now,
  lastInput: active ? now : now - IDLE,
  counting,
  banked: 0,
});

/**
 * Moves the clock to `now`, adding the time since it last moved if that time counted. It never holds more than one
 * beat, because the database gives a late beat no more than 30 seconds.
 */
export function advance(
  clock: StudyClock,
  now: number,
  change: { input?: boolean; counting?: boolean } = {},
): StudyClock {
  const gained = clock.counting ? Math.max(0, Math.min(now, clock.lastInput + IDLE) - clock.at) : 0;
  return {
    at: now,
    lastInput: change.input ? now : clock.lastInput,
    counting: change.counting ?? clock.counting,
    banked: Math.min(BEAT, clock.banked + gained),
  };
}
