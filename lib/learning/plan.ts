import { rank, type MasteryMap } from "./mastery";

/** Quizzes in one day. More than this and nobody does it. */
const A_DAY = 4;

export type PlanState = { mastery: MasteryMap; practicedAt: Record<string, string> };

/**
 * Which topics to quiz on each day, starting today. A new topic needs two quizzes to reach Proficient and one at
 * Learning needs one, so those are split evenly over the days, weakest first, as if each one goes well, with four a day at most. After that the
 * topics take turns, one a day. `done` is what they've quizzed today. It stays on today's list and counts toward it, so
 * passing a quiz doesn't bring up another topic. Nothing is stored: a missed day just spreads over the days left.
 */
export function spreadTopics<T extends { id: string }>(
  topics: T[],
  state: PlanState,
  days: number,
  done: T[] = [],
): T[][] {
  const level = new Map(topics.map((t) => [t.id, rank(state.mastery[t.id] ?? "not_started")]));
  // Longest ago first. Each topic goes to the back of the line when it's planned.
  const line = [...topics].sort((a, b) =>
    (state.practicedAt[a.id] ?? "").localeCompare(state.practicedAt[b.id] ?? ""),
  );
  const quizzes = topics.reduce((sum, t) => sum + Math.max(0, rank("proficient") - level.get(t.id)!), 0);
  const total = Math.max(days, quizzes + done.filter((t) => level.has(t.id)).length);
  return Array.from({ length: days }, (_, day) => {
    const size = Math.min(A_DAY, Math.floor(total / days) + (day < total % days ? 1 : 0));
    const list = day === 0 ? [...done] : [];
    while (list.length < size) {
      let next: T | undefined;
      for (const t of line)
        if (!list.some((d) => d.id === t.id) && (!next || level.get(t.id)! < level.get(next.id)!)) next = t;
      // The same quiz twice in a day doesn't help.
      if (!next) break;
      list.push(next);
      level.set(next.id, Math.min(rank("mastered"), level.get(next.id)! + 1));
      line.push(...line.splice(line.indexOf(next), 1));
    }
    return list;
  });
}
