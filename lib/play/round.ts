import "server-only";
import { richText } from "@/lib/content/guide";
import type { Rich, Unit } from "@/lib/content/types";
import { GAME_IDS, GAMES, type GameId, type Result, type RoundView } from "./games";

// A round is dealt here, stored on the server with its answers, and graded from that stored copy.
type Move = { a: number; b: number; ms: number };
export type Round =
  /** answer[term] = definition */
  | {
      game: "match";
      terms: string[];
      definitions: Rich[];
      answer: number[];
      cards: string[][];
      moves: Move[];
    }
  | {
      game: "recall";
      questions: { definition: Rich; options: string[]; answer: number; card: string }[];
      moves: Move[];
    }
  /** answer = item numbers in the right order */
  | { game: "order"; title: string; items: string[]; dates: string[]; answer: number[]; cards: string[][] }
  /** answer[item] = bucket */
  | { game: "sort"; title: string; buckets: string[]; items: string[]; answer: number[]; cards: string[][] };
export type RoundOf<G extends GameId> = Extract<Round, { game: G }>;
export type Refusal = { error: "bad" | "fast" | "late" };
export type Graded = Omit<Result, "xp" | "best" | "previousBest">;

const PAIRS = 6;
const RECALL_TERMS = 8;
const RECALL_QUESTIONS = 40;
const STEPS = 6;
const SORTED = 10;
const MIN_MS = 300;
const GRACE_MS = 5000;
const MAX_XP = 100;

type Random = () => number;
function shuffle<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Drops anything listed more than once, because it would have two right answers. */
const once = <T>(list: readonly T[], text: (x: T) => string): T[] => {
  const key = (x: T) => text(x).trim().toLowerCase();
  const count = new Map<string, number>();
  for (const x of list) count.set(key(x), (count.get(key(x)) ?? 0) + 1);
  return list.filter((x) => count.get(key(x)) === 1);
};

/** Enough must-know terms to play with only those, so a round never turns on a minor detail. */
const ENOUGH = 20;
function terms(unit: Unit) {
  const mustKnow = unit.terms.filter((t) => t.mustKnow);
  return once(
    once(mustKnow.length >= ENOUGH ? mustKnow : unit.terms, (t) => t.term),
    (t) => richText(t.definition),
  );
}

const dateParts = (date: string) =>
  /^\d{4}-\d{2}/.test(date) ? date.split("-") : [/\d+(?=\D*$)/.exec(date)?.[0] ?? date];
/** "1850" and "1850-09-18" can't be put in order fairly, so only the more exact one is used. */
function clearlyApart(a: string, b: string): boolean {
  const [x, y] = [dateParts(a), dateParts(b)];
  return range(Math.min(x.length, y.length)).some((i) => x[i] !== y[i]);
}

type Sequence = { title: string; steps: { text: string; date?: string }[] };
/** Only one event from each date is used, so `random` gives them all a turn. */
function sequences(unit: Unit, random: Random = () => 0.5): Sequence[] {
  const events = shuffle(
    once(unit.timeline, (e) => e.label),
    random,
  )
    .sort((a, b) => dateParts(b.date).length - dateParts(a.date).length)
    .reduce<Unit["timeline"]>(
      (kept, e) =>
        kept.every((k) => k.sort !== e.sort && clearlyApart(k.date, e.date)) ? [...kept, e] : kept,
      [],
    );
  return [
    {
      title: "Put these events in order, earliest first",
      steps: events.sort((a, b) => a.sort - b.sort).map((e) => ({ text: e.label, date: e.date })),
    },
    ...unit.processes.map((p) => ({
      title: `${p.title}: put the steps in order, first step first`,
      steps: once(p.steps, (s) => s).map((text) => ({ text })),
    })),
  ].filter((s) => s.steps.length >= STEPS);
}

const categorySets = (unit: Unit) =>
  (unit.categories ?? [])
    .map((c) => ({ ...c, items: once(c.items, (i) => i.text) }))
    .filter((c) => c.items.length >= SORTED);

export const supported = (unit: Unit): GameId[] => {
  const has: Record<GameId, boolean> = {
    match: terms(unit).length >= PAIRS,
    recall: terms(unit).length >= RECALL_TERMS,
    order: sequences(unit).length > 0,
    sort: categorySets(unit).length > 0,
  };
  return GAME_IDS.filter((id) => has[id]);
};

const cardOf = (unit: Unit, slug: string) => `${unit.id}.term.${slug}`;
/** Flashcards for the key terms a sentence names. Events, steps, and categories have no cards of their own. */
function cardsNamed(unit: Unit, text: string): string[] {
  const names = (name: string) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu");
  return unit.terms
    .filter((t) => [t.term, ...t.aliases].some((name) => names(name).test(text)))
    .map((t) => cardOf(unit, t.slug));
}

export function deal(unit: Unit, game: GameId, random: Random = Math.random): Round | null {
  if (!supported(unit).includes(game)) return null;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  if (game === "match") {
    const dealt = shuffle(terms(unit), random).slice(0, PAIRS);
    const order = shuffle(range(PAIRS), random);
    return {
      game,
      terms: dealt.map((t) => t.term),
      definitions: order.map((i) => dealt[i]!.definition),
      answer: range(PAIRS).map((i) => order.indexOf(i)),
      cards: dealt.map((t) => [cardOf(unit, t.slug)]),
      moves: [],
    };
  }
  if (game === "recall") {
    const all = terms(unit);
    const queue: typeof all = [];
    while (queue.length < RECALL_QUESTIONS) {
      const next = shuffle(all, random);
      if (next[0] === queue.at(-1)) next.push(next.shift()!);
      queue.push(...next);
    }
    return {
      game,
      questions: queue.slice(0, RECALL_QUESTIONS).map((t) => {
        const far = (x: typeof t) => Math.abs(x.term.length - t.term.length);
        const others = shuffle(all, random)
          .filter((x) => x !== t)
          .sort((a, b) => far(a) - far(b))
          .slice(0, 3);
        const options = shuffle([t, ...others], random);
        return {
          definition: t.definition,
          options: options.map((x) => x.term),
          answer: options.indexOf(t),
          card: cardOf(unit, t.slug),
        };
      }),
      moves: [],
    };
  }
  if (game === "order") {
    const { title, steps } = pick(sequences(unit, random));
    // One from each sixth of the list, so they're spread out instead of bunched into two or three years.
    const chosen = range(STEPS).map((i) => {
      const [from, to] = [i, i + 1].map((x) => Math.floor((x * steps.length) / STEPS)) as [number, number];
      return pick(steps.slice(from, to));
    });
    let order = shuffle(range(STEPS), random);
    if (order.every((x, i) => x === i)) order = [...order.slice(1), 0];
    const items = order.map((i) => chosen[i]!);
    return {
      game,
      title,
      items: items.map((s) => s.text),
      dates: items.map((s) => s.date ?? ""),
      answer: range(STEPS).map((i) => order.indexOf(i)),
      cards: items.map((s) => cardsNamed(unit, s.text)),
    };
  }
  const set = pick(categorySets(unit));
  const items = shuffle(set.items, random).slice(0, SORTED);
  return {
    game,
    title: set.title,
    buckets: set.buckets,
    items: items.map((i) => i.text),
    answer: items.map((i) => set.buckets.indexOf(i.bucket)),
    cards: items.map((i) => cardsNamed(unit, i.text)),
  };
}

/** Lists what the browser may have, field by field, so a new field stays private until it's added here. */
export function view(round: Round): RoundView {
  switch (round.game) {
    case "match":
      return { game: "match", terms: round.terms, definitions: round.definitions };
    case "recall":
      return {
        game: "recall",
        questions: round.questions.map(({ definition, options }) => ({ definition, options })),
      };
    case "order":
      return { game: "order", title: round.title, items: round.items };
    case "sort":
      return { game: "sort", title: round.title, buckets: round.buckets, items: round.items };
  }
}

export const limitMs = (game: GameId) => GAMES[game].seconds * 1000 + GRACE_MS;

const isRight = (round: RoundOf<"match"> | RoundOf<"recall">, m: Move) =>
  (round.game === "match" ? round.answer[m.a] : round.questions[m.a]!.answer) === m.b;

/** Checks one Match pair or one Speed recall answer. `ms` is the server's own time since it dealt the round. */
export function move(
  round: Round,
  a: number,
  b: number,
  ms: number,
): Refusal | { round: Round; correct: boolean; answer?: number } {
  if (round.game !== "match" && round.game !== "recall") return { error: "bad" };
  const last = round.moves.at(-1);
  const reply = (r: typeof round, m: Move) => ({
    round: r,
    correct: isRight(round, m),
    ...(round.game === "recall" && { answer: round.questions[m.a]!.answer }),
  });
  if (round.game === "match") {
    if (!(a in round.terms) || !(b in round.definitions)) return { error: "bad" };
    if (last?.a === a && last.b === b) return reply(round, last);
    if (round.moves.some((m) => isRight(round, m) && (m.a === a || m.b === b))) return { error: "bad" };
  } else {
    if (last?.a === a) return reply(round, last);
    if (a !== round.moves.length || !(b in (round.questions[a]?.options ?? []))) return { error: "bad" };
  }
  if (ms > limitMs(round.game)) return { error: "late" };
  if (ms - (last?.ms ?? 0) < MIN_MS) return { error: "fast" };
  const made = { a, b, ms };
  return reply({ ...round, moves: [...round.moves, made] }, made);
}

const floor = (score: number) => Math.max(0, score);
const unique = (cards: string[]) => [...new Set(cards)];

/** The most items that are already in the right order with each other. `places` lists each item's right place. */
function longestRun(places: number[]): number[] {
  const longest = (runs: number[][]) => runs.reduce((a, b) => (b.length > a.length ? b : a), []);
  const runs: number[][] = [];
  for (const place of places) runs.push([...longest(runs.filter((run) => run.at(-1)! < place)), place]);
  return longest(runs);
}

/** Grades a round. Match and Speed recall use the moves the server recorded; the other two use `given`. */
export function finish(round: Round, given: number[], ms: number): Refusal | Graded {
  const limit = GAMES[round.game].seconds * 1000;
  if (ms > limit + GRACE_MS) return { error: "late" };
  if ((round.game === "match" || round.game === "recall") && given.length) return { error: "bad" };

  if (round.game === "match") {
    const right = round.moves.filter((m) => isRight(round, m));
    const wrong = round.moves.filter((m) => !isRight(round, m));
    const bonus = right.length === PAIRS ? Math.round((40 * Math.max(0, limit - ms)) / limit) : 0;
    const points = floor(right.length * 10 - wrong.length * 5);
    const missed = range(PAIRS).filter((t) => wrong.some((m) => m.a === t) || !right.some((m) => m.a === t));
    return {
      score: points + bonus,
      // XP is for pairs matched. The time bonus only counts toward a best score.
      worth: points,
      limit: null,
      correct: right.length,
      total: PAIRS,
      misses: wrong.length,
      missed: missed.map((t) => ({ text: round.definitions[round.answer[t]!]!, answer: round.terms[t]! })),
      cards: missed.flatMap((t) => round.cards[t]!),
    };
  }
  if (round.game === "recall") {
    let score = 0;
    let streak = 0;
    for (const m of round.moves) {
      streak = isRight(round, m) ? streak + 1 : 0;
      score += streak === 0 ? -5 : streak >= 3 ? 15 : 10;
    }
    score = floor(score);
    const wrong = round.moves.filter((m) => !isRight(round, m)).map((m) => round.questions[m.a]!);
    const missed = wrong.filter((q, i) => wrong.findIndex((x) => x.card === q.card) === i);
    return {
      score,
      worth: Math.min(MAX_XP, Math.round(score / 2)),
      limit: score / 2 > MAX_XP ? "round" : null,
      correct: round.moves.length - wrong.length,
      total: round.moves.length,
      misses: wrong.length,
      missed: missed.map((q) => ({ text: q.definition, answer: q.options[q.answer]! })),
      cards: missed.map((q) => q.card),
    };
  }
  if (given.length !== round.items.length) return { error: "bad" };
  if (round.game === "order") {
    if (new Set(given).size !== STEPS || !given.every((i) => i in round.items)) return { error: "bad" };
    if (ms < MIN_MS * STEPS) return { error: "fast" };
    // Not exact places: pulling one item to the front shifts the other five, and they're still in order.
    const inOrder = longestRun(given.map((item) => round.answer.indexOf(item)));
    const wrong = range(STEPS).filter((place) => !inOrder.includes(place));
    const correct = STEPS - wrong.length;
    const score = correct * 10 + (wrong.length ? 0 : 40);
    return {
      score,
      worth: score,
      limit: null,
      correct,
      total: STEPS,
      misses: wrong.length,
      missed: [],
      cards: unique(wrong.flatMap((place) => round.cards[round.answer[place]!]!)),
      order: round.answer.map((item, place) => ({
        text: round.items[item]!,
        ...(round.dates[item] && { date: round.dates[item] }),
        ...(wrong.includes(place) && { placed: given.indexOf(item) + 1 }),
      })),
    };
  }
  if (!given.every((b) => b === -1 || b in round.buckets)) return { error: "bad" };
  if (ms < MIN_MS * SORTED) return { error: "fast" };
  const wrong = range(SORTED).filter((i) => given[i] !== round.answer[i]);
  const misses = wrong.filter((i) => given[i] !== -1).length;
  const score = floor((SORTED - wrong.length) * 10 - misses * 5);
  return {
    score,
    worth: score,
    limit: null,
    correct: SORTED - wrong.length,
    total: SORTED,
    misses,
    missed: wrong.map((i) => ({ text: round.items[i]!, answer: round.buckets[round.answer[i]!]! })),
    cards: unique(wrong.flatMap((i) => round.cards[i]!)),
  };
}
