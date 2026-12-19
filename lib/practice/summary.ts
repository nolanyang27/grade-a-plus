import { LEVEL_LABEL, rank, type Level } from "@/lib/learning/mastery";
import { plural } from "@/lib/format";
import { minutesFor } from "./outcome";
import type { QuizView, Results } from "./types";

/** "30 questions across every unit. About 35 minutes." A course can open with one unit. */
export const challengeText = (questions: number, units: number) =>
  `${plural(questions, "question")}${units > 1 ? " across every unit" : ""}. About ${plural(minutesFor("course_challenge", questions), "minute")}.`;

/** "You missed one on The River Compact, so it's in your review list." */
export function summary(view: QuizView, results: Results): string {
  const { correct, total } = results;
  const answers = view.items.flatMap((q) => view.answers[q.id] ?? []);
  if (view.closed)
    return `This quiz closed after a day. You answered ${answers.length} of ${view.items.length}.${view.kind === "mistakes" ? "" : " Your level changes only when you finish every question."}`;
  if (!total) return "You scored this one yourself, so there's no grade.";
  if (view.kind === "mistakes")
    return correct === total
      ? "All of them are off your review list."
      : `${correct ? `${correct === 1 ? "One is" : `${correct} are`} off your review list. ` : ""}${total - correct === 1 ? "One stays" : `${total - correct} stay`} on it for next time.`;

  const missed = answers.filter((f) => f.kind !== "frq" && !f.correct);
  const written = answers.filter((f) => f.kind === "frq");
  const low = written.filter((f) => !f.correct).length;
  const topics = [...new Set(missed.map((f) => f.topic.label.replace(/^\S+ /, "")))];
  const on = topics.length === 1 ? ` on ${topics[0]}` : "";
  const score = missed.length
    ? `You missed ${missed.length === 1 ? "one" : missed.length}${on}, so ${missed.length === 1 ? "it's" : "they're"} in your review list.`
    : low
      ? "You got every graded question right."
      : "Nothing missed.";
  if (!low) return written.length ? `${score} Written answers aren't counted in the score.` : score;
  return `${score} Your written ${low === 1 ? "answer isn't" : "answers aren't"} counted in the score, but look ${low === 1 ? "it" : "them"} over below.`;
}

/** A first miss takes a topic from Not started to Attempted. That isn't a step up, so it doesn't say so. */
export function levelChange(from: Level, to: Level): { text: string; up: boolean } {
  const up = rank(to) > rank(from) && to !== "attempted";
  const word =
    from === to ? "Still" : up ? "Up to" : to === "attempted" && from === "not_started" ? "Now" : "Down to";
  return { text: `${word} ${LEVEL_LABEL[to]}`, up };
}
