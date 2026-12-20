// Judges a unit's questions as a set: would a student who knows nothing spot the answers, and is it hard enough?
import type { z } from "zod";
import type { QuestionInput, TermFile } from "./schema";

/**
 * Four equal choices each have a 1 in 4 chance of being the answer or the longest, so small banks are often lopsided by
 * luck. A pattern fails only when luck would do it less than 1 time in 1,000. A unit gets nine such checks, so fewer than
 * 1 honest unit in 100 trips any of them.
 */
const LUCK = 1 / 1000;
/** Past this share a pattern that could still be luck gets a warning. */
const LOPSIDED = 0.4;
/** Easy questions, and extra cards, can be a quarter of the total. Two are always fine, so a tiny unit isn't stuck. */
const overQuarter = (n: number, total: number) => n > Math.max(2, total / 4);
const MUCH_LONGER = { times: 1.5, characters: 15 };

/** The chance of `hits` or more in `tries` when each has a 1 in 4 chance. */
export function oddsOfAtLeast(hits: number, tries: number): number {
  let exactly = 0.75 ** tries;
  let odds = 0;
  for (let i = 0; i <= tries; i++) {
    if (i >= hits) odds += exactly;
    exactly *= (tries - i) / (i + 1) / 3;
  }
  return odds;
}

/** About how long a choice looks on screen. TeX is much longer than the math it draws. */
const looks = (text: string) =>
  text.replace(/\\[([](.+?)\\[)\]]/gs, (_, tex: string) =>
    tex.replace(/\\(left|right|displaystyle|,|;|!)/g, "").replace(/\\[a-zA-Z]+/g, "x").replace(/[{}^_\s]/g, ""),
  ).length;

const short = (id: string) => id.split(".").at(-1)!;

/** `problems` fail a verified AP or Honors unit. `hints` are only ever warnings. */
export function checkBank(
  questions: QuestionInput[],
  terms: Pick<z.infer<typeof TermFile>, "id">[],
  extraCards: number,
): { problems: string[]; hints: string[] } {
  const problems: string[] = [];
  const hints: string[] = [];

  const mcqs = questions.flatMap((q) => {
    const right = q.choices?.find((c) => c.id === q.answer)?.text;
    if (q.kind !== "mcq" || q.choices?.length !== 4 || !right) return [];
    const wrong = Math.max(...q.choices.filter((c) => c.id !== q.answer).map((c) => looks(c.text)));
    return [{ id: short(q.id), answer: q.answer!, right: looks(right), wrong }];
  });
  const n = mcqs.length;
  const tooMany = (hits: number) => oddsOfAtLeast(hits, n) < LUCK;
  const lopsided = (hits: number) => n >= 5 && hits / n > LOPSIDED;

  for (const letter of ["A", "B", "C", "D"]) {
    const hits = mcqs.filter((q) => q.answer === letter).length;
    const message = `${letter} is the right answer for ${hits} of ${n} questions. Spread right answers evenly across A to D`;
    const tooFew = 1 - oddsOfAtLeast(hits + 1, n) < LUCK;
    if (tooMany(hits) || (n > 0 && tooFew)) problems.push(message);
    else if (lopsided(hits)) hints.push(message);
  }

  const longest = mcqs.filter((q) => q.right > q.wrong);
  const message = `the right answer is the longest choice in ${longest.length} of ${n} questions: ${longest.map((q) => q.id).join(", ")}. Shorten it, or lengthen a wrong one`;
  if (tooMany(longest.length)) problems.push(message);
  else if (lopsided(longest.length)) hints.push(message);

  for (const q of mcqs)
    if (q.right >= q.wrong * MUCH_LONGER.times && q.right - q.wrong >= MUCH_LONGER.characters)
      problems.push(`${q.id}: the right answer is much longer than the others, which gives it away`);

  const easy = questions.filter((q) => q.difficulty === 1);
  if (overQuarter(easy.length, questions.length))
    problems.push(
      `${easy.length} of ${questions.length} questions are difficulty 1: ${easy.map((q) => short(q.id)).join(", ")}. At most a quarter can be, so write harder ones in their place`,
    );

  const tested = new Set(questions.flatMap((q) => q.terms ?? []));
  const missing = terms.filter((t) => !tested.has(t.id));
  if (missing.length)
    problems.push(
      `no question tests ${missing.length === 1 ? "this term" : `these ${missing.length} terms`}: ${missing.map((t) => t.id).join(", ")}. Write one, then list the term under its "terms"`,
    );

  if (overQuarter(extraCards, terms.length + extraCards))
    hints.push(
      `${extraCards} of ${terms.length + extraCards} flashcards come from cards.yaml. Most should be key terms, so move what you can to terms.yaml`,
    );
  return { problems, hints };
}
