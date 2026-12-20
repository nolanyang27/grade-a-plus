import { describe, expect, it } from "vitest";
import { practiceTestText, levelChange, summary } from "@/lib/practice/summary";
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
    ...{ left: null, starred: [] },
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

it('describes a practice test by its real size, and one unit isn\'t "every unit"', () => {
  expect(practiceTestText(30, 2)).toBe("30 questions across every unit");
  expect(practiceTestText(30, 1)).toBe("30 questions");
  expect(practiceTestText(1, 1)).toBe("1 question");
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
  it("says which way it went", () => {
    expect(levelChange("not_started", "familiar")).toEqual({ text: "Up to Learning", up: true });
    expect(levelChange("proficient", "familiar")).toEqual({ text: "Down to Learning", up: false });
    expect(levelChange("familiar", "familiar")).toEqual({ text: "Still Learning", up: false });
  });
});

it("says how far they got when time runs out, and that a week is over", () => {
  expect(say([graded(true), null, null], { kind: "ultra" })).toBe("Time ran out with 2 questions left.");
  expect(say([graded(true), null], { kind: "weekly", closed: true })).toBe(
    "That week is over. You answered 1 of 2.",
  );
});
