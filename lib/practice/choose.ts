import type { Question } from "@/lib/content/types";
import { rank, type MasteryMap } from "@/lib/learning/mastery";

export const TOPIC_QUIZ = 6;
export const UNIT_TEST = 15;
export const COURSE_CHALLENGE = 30;
export const FIX = 5;

export type Item = Pick<Question, "id" | "kind" | "topicId">;
/** The student's latest attempt at each question they've seen. */
export type Seen = Record<string, { correct: boolean; at: string } | undefined>;
export type Random = () => number;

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
 * then the rest in proportion to weight. Never gives a group more than it has.
 */
export function allocate(groups: { size: number; weight: number }[], count: number): number[] {
  const given = groups.map(() => 0);
  for (let n = 0; n < count; n++) {
    let best = -1;
    const worth = (i: number) => (given[i] ? 0 : 1000) + groups[i]!.weight / (given[i]! + 1);
    for (let i = 0; i < groups.length; i++)
      if (given[i]! < groups[i]!.size && (best < 0 || worth(i) > worth(best))) best = i;
    if (best < 0) break;
    given[best]!++;
  }
  return given;
}

const graded = (q: Item) => q.kind !== "frq";

/** Adds one written question, last, if there's one they haven't done. More only when the topic has little else. */
export function pickTopicQuiz<T extends Item>(questions: T[], seen: Seen, random?: Random): T[] {
  const auto = byPreference(questions.filter(graded), seen, random);
  const written = byPreference(
    questions.filter((q) => !graded(q)),
    seen,
    random,
  );
  const wanted = Math.max(TOPIC_QUIZ - auto.length, written.some((q) => !seen[q.id]) ? 1 : 0);
  const essays = written.slice(0, wanted);
  return [...shuffle(auto.slice(0, TOPIC_QUIZ - essays.length), random), ...essays];
}

/** Every topic gets a question and weaker topics get more. Written answers can't prove mastery, so they're left out. */
export function pickUnitTest<T extends Item>(
  questions: T[],
  mastery: MasteryMap,
  seen: Seen,
  count = UNIT_TEST,
  random?: Random,
): T[] {
  const topics = shuffle([...new Set(questions.filter(graded).map((q) => q.topicId))], random);
  const pools = topics.map((id) =>
    byPreference(
      questions.filter((q) => graded(q) && q.topicId === id),
      seen,
      random,
    ),
  );
  const shares = allocate(
    pools.map((pool, i) => ({ size: pool.length, weight: 5 - rank(mastery[topics[i]!] ?? "not_started") })),
    count,
  );
  return shuffle(
    pools.flatMap((pool, i) => pool.slice(0, shares[i])),
    random,
  );
}

/** Splits evenly across units, then picks inside each unit like a unit test. Questions stay grouped by unit. */
export function pickChallenge<T extends Item>(
  units: { questions: T[] }[],
  mastery: MasteryMap,
  seen: Seen,
  random?: Random,
): T[] {
  const shares = allocate(
    units.map((u) => ({ size: u.questions.filter(graded).length, weight: 1 })),
    COURSE_CHALLENGE,
  );
  return units.flatMap((u, i) => pickUnitTest(u.questions, mastery, seen, shares[i], random));
}

/** The order each student sees choices in, as original letters: "CADB" puts choice C first. */
export const choiceOrders = (questions: Item[], random?: Random): Record<string, string> =>
  Object.fromEntries(
    questions.filter((q) => q.kind === "mcq").map((q) => [q.id, shuffle([..."ABCD"], random).join("")]),
  );
