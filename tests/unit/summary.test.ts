import { describe, expect, it } from "vitest";
import { challengeText, levelChange, summary } from "@/lib/practice/summary";
import type { Feedback, QuizKind, QuizView } from "@/lib/practice/types";

const topic = { label: "1.2 The River Compact", href: "/" };
const graded = (correct: boolean): Feedback => ({
  ...{ kind: "numeric", correct, xp: 0, topic },
  ...{ given: "1", value: "1", explanation: "" },
});
const written = (correct: boolean): Feedback => ({
  ...{ kind: "frq", correct, xp: 0, topic },
  ...{ text: "x", points: [correct], rubric: ["a"] },
});
function say(answers: (Feedback | null)[], fields: { kind?: QuizKind; closed?: boolean } = {}) {
  const view: QuizView = {
    ...{ id: "s", kind: "topic_quiz", title: "", guides: {}, elapsed: 0, closed: false, results: null },
    ...fields,
    items: answers.map((a, i) => ({ id: `q${i}`, unit: "u", kind: a?.kind ?? "numeric", prompt: "" })),
    answers: Object.fromEntries(answers.flatMap((a, i) => (a ? [[`q${i}`, a]] : []))),
  };
  const auto = answers.filter((a) => a && a.kind !== "frq");
  return summary(view, {
    ...{ correct: auto.filter((a) => a!.correct).length, total: auto.length },
    ...{ xp: 0, levels: [] },
  });
}

it('describes a course challenge by its real size, and one unit isn\'t "every unit"', () => {
  expect(challengeText(30, 2)).toBe("30 questions across every unit. About 35 minutes.");
  expect(challengeText(30, 1)).toBe("30 questions. About 35 minutes.");
  expect(challengeText(1, 1)).toBe("1 question. About 1 minute.");
});

describe("what the results say", () => {
  it("only says nothing was missed when there's nothing to look over", () => {
    expect(say([graded(true)])).toBe("Nothing missed.");
    expect(say([graded(true), written(true)])).toBe(
      "Nothing missed. Written answers aren't counted in the score.",
    );
    expect(say([graded(true), written(false)])).toBe(
      "You got every graded question right. Your written answer isn't counted in the score, but look it over below.",
    );
    expect(say([graded(true), written(false), written(false)])).toBe(
      "You got every graded question right. Your written answers aren't counted in the score, but look them over below.",
    );
  });
  it("keeps written answers out of the review list", () => {
    expect(say([graded(false), written(false)])).toBe(
      "You missed one on The River Compact, so it's in your review list. Your written answer isn't counted in the score, but look it over below.",
    );
    expect(say([graded(false), graded(false)])).toBe(
      "You missed 2 on The River Compact, so they're in your review list.",
    );
    expect(say([written(false)])).toBe("You scored this one yourself, so there's no grade.");
  });
  it("says why a closed quiz didn't change any levels", () => {
    expect(
      say([graded(true), graded(false), written(true), graded(true), null, null], { closed: true }),
    ).toBe(
      "This quiz closed after a day. You answered 4 of 6. Your level changes only when you finish every question.",
    );
    // Fixing mistakes never changes levels, so it doesn't bring them up.
    expect(say([graded(true), null], { closed: true, kind: "mistakes" })).toBe(
      "This quiz closed after a day. You answered 1 of 2.",
    );
  });
});

describe("level changes in words", () => {
  it("doesn't call a first miss a step up", () => {
    expect(levelChange("not_started", "attempted")).toEqual({ text: "Now Attempted", up: false });
    expect(levelChange("not_started", "familiar")).toEqual({ text: "Up to Familiar", up: true });
    expect(levelChange("proficient", "familiar")).toEqual({ text: "Down to Familiar", up: false });
    expect(levelChange("familiar", "familiar")).toEqual({ text: "Still Familiar", up: false });
  });
});
