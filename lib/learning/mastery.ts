/** The database calls Learning "familiar". It also has an "attempted" level that nothing writes anymore. */
export const LEVELS = ["not_started", "familiar", "proficient", "mastered"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = {
  not_started: "Not started",
  familiar: "Learning",
  proficient: "Proficient",
  mastered: "Mastered",
};
export type MasteryMap = Record<string, Level | undefined>;

export const rank = (level: Level) => LEVELS.indexOf(level);
export const isProficient = (level: Level | undefined) => level === "proficient" || level === "mastered";
/** Once a topic is started, it never goes back to Not started. */
const step = (level: Level, by: number) =>
  LEVELS[Math.min(rank("mastered"), Math.max(rank("familiar"), rank(level) + by))]!;

/** The first quiz makes a topic Learning. After that, 70% makes it Proficient, and less drops it a level. */
export function afterTopicQuiz(level: Level, correct: number, total: number): Level {
  if (total <= 0) return level;
  if (level === "not_started") return "familiar";
  if (correct / total < 0.7) return step(level, -1);
  return isProficient(level) ? level : "proficient";
}

/** A topic with this many questions or more can have one wrong and still count as cleared. */
const MISS_FROM = 4;

/** Unit test or course challenge: clearing the topic moves it up a level, and anything less moves it down one. */
export function afterUnitTest(level: Level, correct: number, total: number): Level {
  if (total <= 0) return level;
  return step(level, total - correct <= (total >= MISS_FROM ? 1 : 0) ? 1 : -1);
}

/** Ultra hard mode opens once every topic with questions is Mastered. */
export function ultraOpen(
  unit: { topics: { id: string }[]; questions: { topicId: string }[] },
  mastery: MasteryMap,
): boolean {
  const topics = unit.topics.filter((t) => unit.questions.some((q) => q.topicId === t.id));
  return topics.length > 0 && topics.every((t) => mastery[t.id] === "mastered");
}

export function progressOf(topicIds: string[], mastery: MasteryMap) {
  const proficient = topicIds.filter((id) => isProficient(mastery[id])).length;
  return {
    proficient,
    total: topicIds.length,
    percent: topicIds.length ? Math.round((proficient / topicIds.length) * 100) : 0,
  };
}
