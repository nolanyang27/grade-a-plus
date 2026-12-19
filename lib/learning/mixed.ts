import { allocate, byPreference, shuffle, type Item, type Random, type Seen } from "@/lib/practice/choose";
import { rank, type MasteryMap } from "./mastery";

export const MIXED = 10;

/** Puts the group with the most left next, so the same group comes up twice in a row only if nothing else is left. */
function spread<T>(groups: T[][]): T[] {
  const left = groups.map((g) => [...g]);
  const out: T[] = [];
  for (let last = -1; left.some((g) => g.length);) {
    let next = -1;
    for (let i = 0; i < left.length; i++)
      if (i !== last && left[i]!.length > (left[next]?.length ?? 0)) next = i;
    if (next < 0) next = last;
    out.push(left[next]!.shift()!);
    last = next;
  }
  return out;
}

/**
 * A short set that mixes the topics a student has a level on. Being weak and being out of practice count the same:
 * each is worth up to 4. Empty with fewer than two topics, because then there's nothing to mix.
 */
export function pickMixed<T extends Item>(
  questions: T[],
  mastery: MasteryMap,
  seen: Seen,
  random?: Random,
): T[] {
  // Written answers are self-scored, so they're left out, like in a unit test.
  const usable = questions.filter((q) => q.kind !== "frq" && rank(mastery[q.topicId] ?? "not_started") > 0);
  const lastSeen = new Map<string, number>();
  for (const q of usable) {
    const at = seen[q.id] ? Date.parse(seen[q.id]!.at) : 0;
    lastSeen.set(q.topicId, Math.max(at, lastSeen.get(q.topicId) ?? 0));
  }
  if (lastSeen.size < 2) return [];
  // Most recent first, so a later place means longer ago.
  const topics = shuffle([...lastSeen.keys()], random).sort((a, b) => lastSeen.get(b)! - lastSeen.get(a)!);
  const pools = topics.map((id) =>
    byPreference(
      usable.filter((q) => q.topicId === id),
      seen,
      random,
    ),
  );
  const shares = allocate(
    pools.map((pool, i) => ({
      // More than half from one topic couldn't be kept apart.
      size: Math.min(pool.length, MIXED / 2),
      weight: 5 - rank(mastery[topics[i]!]!) + (4 * i) / (topics.length - 1),
    })),
    MIXED,
  );
  return spread(
    shuffle(
      pools.map((pool, i) => pool.slice(0, shares[i])),
      random,
    ),
  );
}
