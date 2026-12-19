import { DefaultScheduler, type Grade, type State } from "ts-fsrs";

/** One row of `card_state`, minus its ids. */
export type CardRow = {
  due: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: number;
  learning_steps: number;
  scheduled_days: number;
  last_review: string | null;
};
export const GRADES = ["Again", "Hard", "Good", "Easy"] as const;
export const CARD_COLUMNS =
  "due, stability, difficulty, reps, lapses, state, learning_steps, scheduled_days, last_review";
/** Cards in one sitting, the same cap the Today plan uses. */
export const SITTING = 30;
export const SECONDS_PER_CARD = 25;

// FSRS-6, because FSRS-7 needs a second stability number that the table doesn't have. One learning step, so a
// card known on the first try is next seen days later, not minutes.
const scheduler = DefaultScheduler({
  version: "FSRS-6",
  learningSteps: ["10m"],
  relearningSteps: ["10m"],
  enableFuzz: false,
});

async function load(row: CardRow | null, now: Date) {
  const s = await scheduler;
  const fresh = s.newCard({ now });
  if (!row?.last_review) return { s, card: fresh };
  return {
    s,
    card: {
      ...fresh,
      stability: row.stability,
      difficulty: row.difficulty,
      reps: row.reps,
      lapses: row.lapses,
      state: row.state as State,
      scheduleStatus: row.state === 2 ? ("review" as const) : ("learning" as const),
      learningStep: row.learning_steps,
      scheduledDays: row.scheduled_days,
      dueAt: new Date(row.due),
      lastReviewAt: new Date(row.last_review),
    },
  };
}

/** `grade` is 1 to 4: Again, Hard, Good, Easy. */
export async function rateCard(row: CardRow | null, grade: number, now = new Date()): Promise<CardRow> {
  const { s, card } = await load(row, now);
  const next = s.review({ card, grade: grade as Grade, now }).card;
  return {
    due: next.dueAt.toISOString(),
    stability: next.stability,
    difficulty: next.difficulty,
    reps: next.reps,
    lapses: next.lapses,
    state: next.state,
    learning_steps: next.learningStep,
    scheduled_days: next.scheduledDays,
    last_review: now.toISOString(),
  };
}

/** What each button would do: ["10m", "15m", "2d", "8d"]. */
export async function nextReviews(row: CardRow | null, now = new Date()): Promise<string[]> {
  return Promise.all(
    GRADES.map(async (_, i) => wait(Date.parse((await rateCard(row, i + 1, now)).due) - now.getTime())),
  );
}

export function wait(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(minutes / 1440);
  if (days < 60) return `${days}d`;
  return days < 365 ? `${Math.round(days / 30)}mo` : `${(days / 365).toFixed(1)}y`;
}

/** Splits a deck into cards that are due (most overdue first) and cards never studied. */
export function sortDeck<T extends { id: string }>(
  cards: T[],
  due: Record<string, string>,
  now = Date.now(),
) {
  const when = (c: T) => Date.parse(due[c.id]!);
  const started = cards.filter((c) => due[c.id]);
  const later = started.filter((c) => when(c) > now).map(when);
  return {
    due: started.filter((c) => when(c) <= now).sort((a, b) => when(a) - when(b)),
    fresh: cards.filter((c) => !due[c.id]),
    nextDue: later.length ? wait(Math.min(...later) - now) : null,
  };
}
