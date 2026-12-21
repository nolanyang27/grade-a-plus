import type { Question } from "@/lib/content/types";
import { rank, type MasteryMap } from "@/lib/learning/mastery";

export const TOPIC_QUIZ = 6;
/** A student's first test on a unit, then every one after they've finished one. Both use less when the bank is small. */
export const UNIT_TEST = 30;
export const NEXT_UNIT_TEST = 25;
export const COURSE_CHALLENGE = 30;
export const FIX = 5;
export const ULTRA = 20;
/** Seconds for each question in ultra hard mode. */
export const ULTRA_PACE = 45;
export const WEEKLY = 10;
export const STARRED = 10;

type Item = Pick<Question, "id" | "kind" | "topicId">;
/** The student's latest attempt at each question they've seen. */
export type Seen = Record<string, { correct: boolean; at: string } | undefined>;
type Random = () => number;

export function shuffle<T>(list: readonly T[], random: Random = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Unseen first, then ones they last got wrong, then the rest. Oldest first within each group. */
export function byPreference<T extends Item>(questions: T[], seen: Seen, random?: Random): T[] {
  const group = (q: T) => (!seen[q.id] ? 0 : seen[q.id]!.correct ? 2 : 1);
  const at = (q: T) => (seen[q.id] ? Date.parse(seen[q.id]!.at) : 0);
  return shuffle(questions, random).sort((a, b) => group(a) - group(b) || at(a) - at(b));
}

/**
 * Splits `count` questions between groups: one each first (heaviest groups first if there isn't room),
 * then the rest in proportion to weight. Never gives a group more than it has. `tier` rates a group's next question
 * once it has `given`. It doesn't affect the first one each group gets. After that, a lower tier is used up in every
 * group before a higher one is touched.
 */
export function allocate(
  groups: { size: number; weight: number; tier?: (given: number) => number }[],
  count: number,
): number[] {
  const given = groups.map(() => 0);
  for (let n = 0; n < count; n++) {
    let best = -1;
    const worth = (i: number) => {
      const { weight, tier } = groups[i]!;
      return given[i] ? weight / (given[i]! + 1) - 100 * (tier?.(given[i]!) ?? 0) : 1000 + weight;
    };
    for (let i = 0; i < groups.length; i++)
      if (given[i]! < groups[i]!.size && (best < 0 || worth(i) > worth(best))) best = i;
    if (best < 0) break;
    given[best]!++;
  }
  return given;
}

const graded = (q: Item) => q.kind !== "frq";
type Leveled = Item & Pick<Question, "difficulty">;

/**
 * The preference above comes first, so a hard question they know never pushes out a new one. Inside new and missed, the
 * hardest come first. Known ones stay oldest first, so they rotate, but easy ones wait until the rest run out.
 */
function forQuiz<T extends Leveled>(questions: T[], seen: Seen, random?: Random): T[] {
  const place = (q: T) =>
    !seen[q.id] ? 3 - q.difficulty : !seen[q.id]!.correct ? 13 - q.difficulty : q.difficulty > 1 ? 20 : 21;
  return byPreference(questions, seen, random).sort((a, b) => place(a) - place(b));
}

/** Adds one written question, last, if there's one they haven't done. More only when the topic has little else. */
export function pickTopicQuiz<T extends Leveled>(questions: T[], seen: Seen, random?: Random): T[] {
  const auto = forQuiz(questions.filter(graded), seen, random);
  const written = forQuiz(
    questions.filter((q) => !graded(q)),
    seen,
    random,
  );
  const wanted = Math.max(TOPIC_QUIZ - auto.length, written.some((q) => !seen[q.id]) ? 1 : 0);
  const essays = written.slice(0, wanted);
  return [...shuffle(auto.slice(0, TOPIC_QUIZ - essays.length), random), ...essays];
}

/** One topic's questions in the order a test uses them, each with its tier. */
function forTest<T extends Leveled>(questions: T[], seen: Seen, next: boolean, random?: Random) {
  const list = byPreference(questions, seen, random);
  const hardest = (qs: T[]) => [...qs].sort((a, b) => b.difficulty - a.difficulty);
  const tiered = (tier: number, qs: T[]) => qs.map((q) => ({ q, tier }));
  if (!next) return hardest(list).map((q) => ({ q, tier: 3 - q.difficulty }));

  const missed = hardest(list.filter((q) => seen[q.id]?.correct === false));
  const fresh = hardest(list.filter((q) => !seen[q.id] && q.difficulty > 1));
  // Takes turns, so a long list of misses can't keep every new question out.
  const turns = Array.from({ length: Math.max(missed.length, fresh.length) }, (_, i) => [
    ...missed.slice(i, i + 1),
    ...fresh.slice(i, i + 1),
  ]);
  const known = list.filter((q) => seen[q.id]?.correct && q.difficulty > 1);
  const easy = list.filter((q) => seen[q.id]?.correct !== false && q.difficulty === 1);
  return [...tiered(0, turns.flat()), ...tiered(1, known), ...tiered(2, easy)];
}

/**
 * Every topic gets a question and weaker topics get more. Written answers can't prove mastery, so they're left out.
 * After that, a first test takes the hardest questions left in the unit. Once they've finished one, `next` is true:
 * missed and new questions come first, then hard ones they know, then easy ones.
 */
export function pickUnitTest<T extends Leveled>(
  questions: T[],
  mastery: MasteryMap,
  seen: Seen,
  next = false,
  count = next ? NEXT_UNIT_TEST : UNIT_TEST,
  random?: Random,
): T[] {
  const topics = shuffle([...new Set(questions.filter(graded).map((q) => q.topicId))], random);
  const pools = topics.map((id) =>
    forTest(
      questions.filter((q) => graded(q) && q.topicId === id),
      seen,
      next,
      random,
    ),
  );
  const shares = allocate(
    pools.map((pool, i) => ({
      size: pool.length,
      weight: 5 - rank(mastery[topics[i]!] ?? "not_started"),
      tier: (given) => pool[given]!.tier,
    })),
    count,
  );
  return shuffle(
    pools.flatMap((pool, i) => pool.slice(0, shares[i]).map(({ q }) => q)),
    random,
  );
}

/** Splits evenly across units, then picks inside each unit like a later unit test. Questions stay grouped by unit. */
export function pickChallenge<T extends Leveled>(
  units: { questions: T[] }[],
  mastery: MasteryMap,
  seen: Seen,
  random?: Random,
): T[] {
  const shares = allocate(
    units.map((u) => ({ size: u.questions.filter(graded).length, weight: 1 })),
    COURSE_CHALLENGE,
  );
  return units.flatMap((u, i) => pickUnitTest(u.questions, mastery, seen, true, shares[i], random));
}

/** The order each student sees choices in, as original letters: "CADB" puts choice C first. */
export const choiceOrders = (questions: Item[], random?: Random): Record<string, string> =>
  Object.fromEntries(
    questions.filter((q) => q.kind === "mcq").map((q) => [q.id, shuffle([..."ABCD"], random).join("")]),
  );

/** The hardest questions in the unit. Among equally hard ones: new, then missed, then known. */
export function pickUltra<T extends Leveled>(questions: T[], seen: Seen, random?: Random): T[] {
  const hardest = byPreference(questions.filter(graded), seen, random).sort(
    (a, b) => b.difficulty - a.difficulty,
  );
  return shuffle(hardest.slice(0, ULTRA), random);
}

/** The same numbers every time for the same text. */
function seeded(text: string): Random {
  let state = 2166136261;
  for (const c of text) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The week's questions for a course, the same for every student. `monday` is when the week starts. The course's harder
 * questions are put in one fixed order and each week takes the next ten, so none repeats until they've all been used.
 */
export function pickWeekly<T extends Leveled>(courseId: string, questions: T[], monday: string): T[] {
  const pool = questions.filter((q) => graded(q) && q.difficulty > 1).sort((a, b) => (a.id < b.id ? -1 : 1));
  const order = shuffle(pool, seeded(courseId));
  const week = Math.floor(Date.parse(monday) / (7 * 86_400_000));
  return Array.from(
    { length: Math.min(WEEKLY, order.length) },
    (_, i) => order[(week * WEEKLY + i) % order.length]!,
  );
}

type Daily = Item & Pick<Question, "stimulus">;
/**
 * The question of the day. Each pool is a course (only the units this student has practiced) or the school's questions.
 * The pools take turns, a day each, and each walks through its own questions in a fixed shuffled order. Only multiple
 * choice with nothing to read first, so it fits on the dashboard. Null when there's none.
 */
export function pickDaily<T extends Daily>(pools: { id: string; questions: T[] }[], day: string): T | null {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
  const open = pools
    .map(({ id, questions }) => ({
      id,
      pool: questions.filter((q) => q.kind === "mcq" && !q.stimulus).sort(byId),
    }))
    .filter((c) => c.pool.length)
    .sort(byId);
  if (!open.length) return null;
  const count = Math.floor(Date.parse(day) / 86_400_000);
  const { id, pool } = open[count % open.length]!;
  // Counting this pool's own turns, so with three pools it still reaches every question, not one in three.
  return shuffle(pool, seeded(`${id}:daily`))[Math.floor(count / open.length) % pool.length]!;
}

/** The order a student sees the day's choices in. Worked out again when they answer, so nothing is saved before then. */
export const dailyOrders = (question: Item, user: string, day: string) =>
  choiceOrders([question], seeded(`${user}:${day}`));
