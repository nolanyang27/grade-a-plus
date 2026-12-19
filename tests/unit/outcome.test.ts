import { describe, expect, it } from "vitest";
import {
  kindOf,
  levelsAfter,
  minutesFor,
  scoreOf,
  storedKind,
  XP,
  type Outcome,
} from "@/lib/practice/outcome";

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
  it("only written answers: up to Familiar, never higher", () => {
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
  it("never sends Mastered from a topic quiz", () => {
    expect(levelsAfter("topic_quiz", answers("t", 6, 0), { t: "mastered" })).toEqual([]);
    expect(levelsAfter("topic_quiz", answers("t", 0, 6), { t: "mastered" })[0]!.to).toBe("proficient");
  });
  it("fixing mistakes changes no levels", () =>
    expect(levelsAfter("mistakes", answers("t", 5, 0), {})).toEqual([]));
  it("mixed review changes no levels, up or down", () =>
    expect(levelsAfter("mixed", [...answers("a", 2, 0), ...answers("b", 0, 2)], { b: "mastered" })).toEqual(
      [],
    ));
});

it("mixed review is stored and paid as a topic quiz, and told apart by what it covers", () => {
  expect(storedKind("mixed")).toBe("topic_quiz");
  expect(XP.mixed).toBe(XP.topic_quiz);
  expect(kindOf("topic_quiz", "sample-course")).toBe("mixed");
  expect(kindOf("topic_quiz", "sample-course.u1.1-1-salt-towns")).toBe("topic_quiz");
  expect(kindOf("course_challenge", "sample-course")).toBe("course_challenge");
  expect(kindOf("mistakes", "all")).toBe("mistakes");
});

it("the score leaves out written answers", () =>
  expect(scoreOf([...answers("t", 4, 1), written("t", 3, 3)])).toEqual({ correct: 4, total: 5 }));
it("time estimates match the ones in the spec", () => {
  expect(minutesFor("unit_test", 15)).toBe(20);
  expect(minutesFor("course_challenge", 30)).toBe(35);
  expect(minutesFor("mistakes", 5)).toBe(8);
});
