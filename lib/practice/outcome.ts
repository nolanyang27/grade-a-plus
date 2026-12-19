import { afterSelfScored, afterTopicQuiz, afterUnitTest, type MasteryMap } from "@/lib/learning/mastery";
import type { LevelChange, QuizKind } from "./types";

/** XP for a correct answer. Fixing mistakes clears them from the review list and pays nothing. */
export const XP: Record<QuizKind, number> = {
  topic_quiz: 10,
  unit_test: 15,
  course_challenge: 20,
  mistakes: 0,
  mixed: 10,
};

/**
 * The database has no kind for mixed review. It's stored as a topic quiz on a whole course, so it earns the same XP
 * under the same limits. Topic ids have dots and course ids can't.
 */
export const storedKind = (kind: QuizKind) => (kind === "mixed" ? "topic_quiz" : kind);
export const kindOf = (stored: QuizKind, ref: string): QuizKind =>
  stored === "topic_quiz" && !ref.includes(".") ? "mixed" : stored;

/** Only the activities in the spec's mastery table move levels. Mixed review may ask just one question on a topic. */
export const changesLevels = (kind: QuizKind) => kind !== "mistakes" && kind !== "mixed";

/** `points` is set only for written answers the student scored. */
export type Outcome = { topicId: string; correct: boolean; points?: boolean[] };

/** The level of every topic practiced, including ones that stayed put, so "last practiced" stays right. */
export function levelsAfter(kind: QuizKind, outcomes: Outcome[], mastery: MasteryMap): LevelChange[] {
  if (!changesLevels(kind)) return [];
  return [...new Set(outcomes.map((o) => o.topicId))].flatMap((topic) => {
    const mine = outcomes.filter((o) => o.topicId === topic);
    const auto = mine.filter((o) => !o.points);
    const right = auto.filter((o) => o.correct).length;
    const from = mastery[topic] ?? "not_started";
    let to = from;
    if (auto.length)
      to =
        kind === "topic_quiz"
          ? afterTopicQuiz(from, right, auto.length)
          : afterUnitTest(from, right === auto.length);
    for (const { points } of mine)
      if (points) to = afterSelfScored(to, points.filter(Boolean).length, points.length);
    // The database refuses to write Mastered from a topic quiz, even when nothing changed.
    return kind === "topic_quiz" && to === "mastered" ? [] : [{ topic, from, to }];
  });
}

/** Written answers are self-scored, so they don't count in "5 of 6". */
export function scoreOf(outcomes: Outcome[]) {
  const auto = outcomes.filter((o) => !o.points);
  return { correct: auto.filter((o) => o.correct).length, total: auto.length };
}

const PER_QUESTION: Record<QuizKind, number> = {
  topic_quiz: 4 / 3,
  unit_test: 4 / 3,
  course_challenge: 35 / 30,
  mistakes: 1.5,
  mixed: 4 / 3,
};
export const minutesFor = (kind: QuizKind, questions: number) =>
  Math.max(1, Math.round(questions * PER_QUESTION[kind]));
