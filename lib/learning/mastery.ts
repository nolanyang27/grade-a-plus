export const LEVELS = ["not_started", "attempted", "familiar", "proficient", "mastered"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = {
  not_started: "Not started",
  attempted: "Attempted",
  familiar: "Familiar",
  proficient: "Proficient",
  mastered: "Mastered",
};
export type MasteryMap = Record<string, Level | undefined>;

export const rank = (level: Level) => LEVELS.indexOf(level);
export const isProficient = (level: Level | undefined) => level === "proficient" || level === "mastered";
const step = (level: Level, by: number, min: number, max: number) =>
  LEVELS[Math.min(max, Math.max(min, rank(level) + by))]!;

/** Topic quiz: under 70% can drop a level, 70 to 99% reaches Familiar, 100% moves up one, never past Proficient. */
export function afterTopicQuiz(level: Level, correct: number, total: number): Level {
  if (total <= 0) return level;
  // A perfect first quiz reaches Familiar, the same as 70% would. Otherwise it would score worse than 70%.
  if (correct === total)
    return isProficient(level) ? level : step(level, 1, rank("familiar"), rank("proficient"));
  if (correct / total >= 0.7) return rank(level) < rank("familiar") ? "familiar" : level;
  if (level === "not_started") return "attempted";
  return isProficient(level) ? step(level, -1, 0, 4) : level;
}

/** A topic with this many questions or more can have one wrong and still count as cleared. */
const MISS_FROM = 4;
/** How the start cards explain the rule below. */
export const TEST_EFFECT =
  "Get every question on a topic right and it moves up a level, as high as Mastered. You can miss one question on a topic with four or more. Miss more than that and the topic drops a level.";

/** Unit test or course challenge: clearing the topic moves it up, and anything less moves it down one. */
export function afterUnitTest(level: Level, correct: number, total: number): Level {
  if (total <= 0) return level;
  if (total - correct <= (total >= MISS_FROM ? 1 : 0))
    return isProficient(level) ? "mastered" : level === "familiar" ? "proficient" : "familiar";
  return step(level, -1, rank("attempted"), 4);
}

/** Self-scored free response: 70% of the points reaches Familiar, never higher. */
export function afterSelfScored(level: Level, points: number, total: number): Level {
  return total > 0 && points / total >= 0.7 && rank(level) < rank("familiar") ? "familiar" : level;
}

export function progressOf(topicIds: string[], mastery: MasteryMap) {
  const proficient = topicIds.filter((id) => isProficient(mastery[id])).length;
  return {
    proficient,
    total: topicIds.length,
    percent: topicIds.length ? Math.round((proficient / topicIds.length) * 100) : 0,
  };
}
