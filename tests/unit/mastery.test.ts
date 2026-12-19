import { describe, expect, it } from "vitest";
import {
  afterSelfScored,
  afterTopicQuiz,
  afterUnitTest,
  LEVELS,
  progressOf,
  type Level,
} from "@/lib/learning/mastery";

const table = (fn: (l: Level) => Level) => LEVELS.map(fn);

describe("topic quiz", () => {
  it("under 70%", () =>
    expect(table((l) => afterTopicQuiz(l, 4, 6))).toEqual([
      "attempted",
      "attempted",
      "familiar",
      "familiar",
      "proficient",
    ]));
  it("70 to 99%", () =>
    expect(table((l) => afterTopicQuiz(l, 5, 6))).toEqual([
      "familiar",
      "familiar",
      "familiar",
      "proficient",
      "mastered",
    ]));
  it("exactly 70% counts as 70%", () => expect(afterTopicQuiz("attempted", 7, 10)).toBe("familiar"));
  it("100%", () =>
    expect(table((l) => afterTopicQuiz(l, 6, 6))).toEqual([
      "familiar",
      "familiar",
      "proficient",
      "proficient",
      "mastered",
    ]));
  it("no questions changes nothing", () =>
    expect(table((l) => afterTopicQuiz(l, 0, 0))).toEqual([...LEVELS]));
});
describe("unit test and course challenge", () => {
  const UP = ["familiar", "familiar", "proficient", "mastered", "mastered"];
  const DOWN = ["attempted", "attempted", "attempted", "familiar", "proficient"];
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
  ])("%i of %i moves every level down, never below Attempted", (correct, total) =>
    expect(table((l) => afterUnitTest(l, correct, total))).toEqual(DOWN),
  );
  it("no questions changes nothing", () => expect(table((l) => afterUnitTest(l, 0, 0))).toEqual([...LEVELS]));
});
describe("self-scored", () => {
  it("70% or more", () =>
    expect(table((l) => afterSelfScored(l, 7, 10))).toEqual([
      "familiar",
      "familiar",
      "familiar",
      "proficient",
      "mastered",
    ]));
  it("under 70%", () => expect(table((l) => afterSelfScored(l, 2, 3))).toEqual([...LEVELS]));
});
it("only a unit test or course challenge reaches Mastered", () => {
  for (const l of LEVELS.slice(0, 4))
    for (let c = 0; c <= 6; c++) {
      expect(afterTopicQuiz(l, c, 6)).not.toBe("mastered");
      expect(afterSelfScored(l, c, 6)).not.toBe("mastered");
    }
});
it("counts Proficient and Mastered", () =>
  expect(progressOf(["a", "b", "c", "d"], { a: "mastered", b: "proficient", c: "familiar" })).toEqual({
    proficient: 2,
    total: 4,
    percent: 50,
  }));
