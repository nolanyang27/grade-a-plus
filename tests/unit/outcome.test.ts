import { describe, expect, it } from "vitest";
import { levelsAfter, minutesFor, scoreOf, type Outcome } from "@/lib/practice/outcome";

const answers = (topicId: string, right: number, wrong: number): Outcome[] => [
  ...Array.from({ length: right }, () => ({ topicId, correct: true })),
  ...Array.from({ length: wrong }, () => ({ topicId, correct: false })),
];
const written = (topicId: string, got: number, of: number): Outcome => ({
  topicId,
  correct: got / of >= 0.7,
  points: Array.from({ length: of }, (_, i) => i < got),
});

describe("levels after a quiz", () => {
  it("topic quiz", () => {
    expect(levelsAfter("topic_quiz", answers("t", 6, 0), { t: "familiar" })).toEqual([
      { topic: "t", from: "familiar", to: "proficient" },
    ]);
    expect(levelsAfter("topic_quiz", answers("t", 1, 5), { t: "proficient" })).toEqual([
      { topic: "t", from: "proficient", to: "familiar" },
    ]);
  });
  it("a written answer doesn't help or hurt the graded part", () => {
    expect(
      levelsAfter("topic_quiz", [...answers("t", 5, 0), written("t", 0, 3)], { t: "familiar" })[0]!.to,
    ).toBe("proficient");
    expect(levelsAfter("topic_quiz", [...answers("t", 1, 4), written("t", 3, 3)], {})[0]!.to).toBe(
      "familiar",
    );
  });
  it("only written answers: up to Learning, never higher", () => {
    expect(levelsAfter("topic_quiz", [written("t", 3, 3)], {})[0]!.to).toBe("familiar");
    expect(levelsAfter("topic_quiz", [written("t", 3, 3)], { t: "familiar" })[0]!.to).toBe("familiar");
  });
  it("unit test scores each topic on its own", () =>
    expect(
      levelsAfter("unit_test", [...answers("a", 3, 0), ...answers("b", 2, 1), ...answers("c", 1, 0)], {
        a: "proficient",
        b: "proficient",
      }),
    ).toEqual([
      { topic: "a", from: "proficient", to: "mastered" },
      { topic: "b", from: "proficient", to: "familiar" },
      { topic: "c", from: "not_started", to: "familiar" },
    ]));
  it.each(["unit_test", "course_challenge"] as const)(
    "%s: one miss is fine on a topic with four or more",
    (kind) =>
      expect(
        levelsAfter(
          kind,
          [...answers("three", 2, 1), ...answers("four", 3, 1), ...answers("two-wrong", 2, 2)],
          { three: "mastered", four: "mastered", "two-wrong": "proficient" },
        ),
      ).toEqual([
        { topic: "three", from: "mastered", to: "proficient" },
        { topic: "four", from: "mastered", to: "mastered" },
        { topic: "two-wrong", from: "proficient", to: "familiar" },
      ]),
  );
  it("a question that was never answered doesn't count toward the four", () =>
    // Dealt four, but one left the site, so only three can be scored.
    expect(levelsAfter("unit_test", answers("t", 2, 1), { t: "proficient" })[0]!.to).toBe("familiar"));
  it("a topic quiz has room for a miss", () =>
    expect(levelsAfter("topic_quiz", answers("t", 5, 1), { t: "familiar" })[0]!.to).toBe("proficient"));
  it("never sends Mastered from a topic quiz", () => {
    expect(levelsAfter("topic_quiz", answers("t", 6, 0), { t: "mastered" })).toEqual([]);
    expect(levelsAfter("topic_quiz", answers("t", 0, 6), { t: "mastered" })[0]!.to).toBe("proficient");
  });
  it("fixing mistakes changes no levels", () =>
    expect(levelsAfter("mistakes", answers("t", 5, 0), {})).toEqual([]));
});

it("the score leaves out written answers", () =>
  expect(scoreOf([...answers("t", 4, 1), written("t", 3, 3)])).toEqual({ correct: 4, total: 5 }));
it("time estimates match the ones in the spec", () => {
  expect(minutesFor("unit_test", 15)).toBe(20);
  expect(minutesFor("unit_test", 25)).toBe(33);
  expect(minutesFor("unit_test", 30)).toBe(40);
  expect(minutesFor("course_challenge", 30)).toBe(35);
  expect(minutesFor("mistakes", 5)).toBe(8);
});

it.each(["mistakes", "ultra", "weekly", "starred", "daily"] as const)("%s never moves a topic", (kind) =>
  expect(levelsAfter(kind, answers("t", 6, 0), { t: "mastered" })).toEqual([]),
);
