import { describe, expect, it } from "vitest";
import { afterTopicQuiz, afterUnitTest, LEVELS, progressOf, type Level } from "@/lib/learning/mastery";

const table = (fn: (l: Level) => Level) => LEVELS.map(fn);

describe("topic quiz", () => {
  it("the first one makes a topic Learning, whatever the score", () => {
    for (let right = 0; right <= 6; right++) expect(afterTopicQuiz("not_started", right, 6)).toBe("familiar");
  });
  it("70% or more after that makes it Proficient, never Mastered", () => {
    for (const [right, total] of [
      [6, 6],
      [5, 6],
      [7, 10],
    ] as const)
      expect(table((l) => afterTopicQuiz(l, right, total))).toEqual([
        "familiar",
        "proficient",
        "proficient",
        "mastered",
      ]);
  });
  it("under 70% drops a level, never below Learning", () =>
    expect(table((l) => afterTopicQuiz(l, 4, 6))).toEqual([
      "familiar",
      "familiar",
      "familiar",
      "proficient",
    ]));
  it("no questions changes nothing", () =>
    expect(table((l) => afterTopicQuiz(l, 0, 0))).toEqual([...LEVELS]));
});
it("two good quizzes and a good unit test take a topic to Mastered", () => {
  const twice = afterTopicQuiz(afterTopicQuiz("not_started", 5, 6), 5, 6);
  expect(afterUnitTest(twice, 3, 3)).toBe("mastered");
});
describe("unit test and course challenge", () => {
  const UP = ["familiar", "proficient", "mastered", "mastered"];
  const DOWN = ["familiar", "familiar", "familiar", "proficient"];
  it.each([
    [1, 1],
    [3, 3],
    [4, 4],
    [3, 4],
    [4, 5],
    [11, 12],
  ])("%i of %i moves every level up, and Mastered stays", (correct, total) =>
    expect(table((l) => afterUnitTest(l, correct, total))).toEqual(UP),
  );
  it.each([
    [0, 1],
    [1, 2],
    [2, 3],
    [2, 4],
    [0, 4],
    [10, 12],
  ])("%i of %i moves every level down, never below Learning", (correct, total) =>
    expect(table((l) => afterUnitTest(l, correct, total))).toEqual(DOWN),
  );
  it("no questions changes nothing", () => expect(table((l) => afterUnitTest(l, 0, 0))).toEqual([...LEVELS]));
});
it("counts Proficient and Mastered", () =>
  expect(progressOf(["a", "b", "c", "d"], { a: "mastered", b: "proficient", c: "familiar" })).toEqual({
    proficient: 2,
    total: 4,
    percent: 50,
  }));
