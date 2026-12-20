import { afterTopicQuiz, afterUnitTest, type MasteryMap } from "@/lib/learning/mastery";
import type { LevelChange, QuizKind } from "./types";

/** XP for a correct answer. Fixing mistakes clears them from the review list and pays nothing. */
export const XP: Record<QuizKind, number> = {
  topic_quiz: 10,
  unit_test: 15,
  course_challenge: 20,
  mistakes: 0,
};

/** `points` is set only for written answers the student scored. */
export type Outcome = { topicId: string; correct: boolean; points?: boolean[] };

/** The level of every topic practiced, including ones that stayed put, so "last practiced" stays right. */
export function levelsAfter(kind: QuizKind, outcomes: Outcome[], mastery: MasteryMap): LevelChange[] {
  if (kind === "mistakes") return [];
  return [...new Set(outcomes.map((o) => o.topicId))].flatMap((topic) => {
    const mine = outcomes.filter((o) => o.topicId === topic);
    const auto = mine.filter((o) => !o.points);
    const right = auto.filter((o) => o.correct).length;
    const from = mastery[topic] ?? "not_started";
    const after = kind === "topic_quiz" ? afterTopicQuiz : afterUnitTest;
    // Written answers are self-scored, so on their own they only start a topic.
    const to = auto.length ? after(from, right, auto.length) : from === "not_started" ? "familiar" : from;
    // The database refuses to write Mastered from a topic quiz, even when nothing changed.
    return kind === "topic_quiz" && to === "mastered" ? [] : [{ topic, from, to }];
  });
}

/** Written answers are self-scored, so they don't count in "5 of 6". */
export function scoreOf(outcomes: Outcome[]) {
  const auto = outcomes.filter((o) => !o.points);
  return { correct: auto.filter((o) => o.correct).length, total: auto.length };
}

/** Only for deciding how much fits in the Today plan. Students never see it. */
const PER_QUESTION: Record<QuizKind, number> = {
  topic_quiz: 4 / 3,
  unit_test: 4 / 3,
  course_challenge: 35 / 30,
  mistakes: 1.5,
};
export const minutesFor = (kind: QuizKind, questions: number) =>
  Math.max(1, Math.round(questions * PER_QUESTION[kind]));
