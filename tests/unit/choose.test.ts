import { describe, expect, it } from "vitest";
import {
  allocate,
  byPreference,
  choiceOrders,
  pickChallenge,
  pickTopicQuiz,
  pickUnitTest,
  type Seen,
} from "@/lib/practice/choose";

const make = (topicId: string, n: number, kind: "mcq" | "numeric" | "frq" = "mcq") =>
  Array.from({ length: n }, (_, i) => ({ id: `${topicId}.${kind}${i}`, topicId, kind }));
const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
const perTopic = (list: { topicId: string }[]) =>
  list.reduce<Record<string, number>>((n, q) => ({ ...n, [q.topicId]: (n[q.topicId] ?? 0) + 1 }), {});

describe("preference", () => {
  const [a, b, c, d, e] = make("t", 5);
  const seen: Seen = {
    [b!.id]: { correct: true, at: at(9) },
    [c!.id]: { correct: false, at: at(8) },
    [d!.id]: { correct: true, at: at(1) },
    [e!.id]: { correct: false, at: at(2) },
  };
  it("is unseen, then missed, then oldest seen", () => {
    for (let i = 0; i < 20; i++)
      expect(byPreference([a!, b!, c!, d!, e!], seen).map((q) => q.id)).toEqual(
        [a, e, c, d, b].map((q) => q!.id),
      );
  });
  it("varies the order of unseen questions", () => {
    const orders = new Set(
      Array.from({ length: 50 }, () =>
        byPreference(make("t", 6), {})
          .map((q) => q.id)
          .join(),
      ),
    );
    expect(orders.size).toBeGreaterThan(5);
  });
});

describe("topic quiz", () => {
  it("has 6 different questions", () => {
    const quiz = pickTopicQuiz(make("t", 20), {});
    expect(new Set(quiz.map((q) => q.id)).size).toBe(6);
  });
  it("uses what exists when the topic is small", () =>
    expect(pickTopicQuiz(make("t", 3), {})).toHaveLength(3));
  it("ends with one new written question", () => {
    const quiz = pickTopicQuiz([...make("t", 3, "frq"), ...make("t", 10)], {});
    expect(quiz.map((q) => q.kind)).toEqual(["mcq", "mcq", "mcq", "mcq", "mcq", "frq"]);
  });
  it("doesn't repeat a written question they've done when there are enough others", () => {
    const seen = { "t.frq0": { correct: true, at: at(1) } };
    expect(
      pickTopicQuiz([...make("t", 1, "frq"), ...make("t", 10)], seen).some((q) => q.kind === "frq"),
    ).toBe(false);
    expect(pickTopicQuiz([...make("t", 1, "frq"), ...make("t", 5)], seen)).toHaveLength(6);
  });
  it("handles a topic with no questions", () => expect(pickTopicQuiz([], {})).toEqual([]));
});

describe("allocate", () => {
  it("gives everyone one first, then follows weight", () =>
    expect(
      allocate(
        [
          { size: 9, weight: 5 },
          { size: 9, weight: 1 },
          { size: 9, weight: 1 },
        ],
        8,
      ),
    ).toEqual([6, 1, 1]));
  it("never gives more than a group has", () =>
    expect(
      allocate(
        [
          { size: 2, weight: 5 },
          { size: 3, weight: 1 },
        ],
        10,
      ),
    ).toEqual([2, 3]));
  it("covers the heaviest groups when there isn't room for all", () =>
    expect(
      allocate(
        [
          { size: 5, weight: 1 },
          { size: 5, weight: 4 },
          { size: 5, weight: 3 },
        ],
        2,
      ),
    ).toEqual([0, 1, 1]));
  it("skips empty groups", () =>
    expect(
      allocate(
        [
          { size: 0, weight: 5 },
          { size: 4, weight: 1 },
        ],
        3,
      ),
    ).toEqual([0, 3]));
});

describe("unit test", () => {
  const topics = ["a", "b", "c", "d"];
  const all = topics.flatMap((t) => make(t, 10));
  it("has 15 questions with every topic covered and weaker topics weighted", () => {
    const test = pickUnitTest(all, { a: "mastered", b: "proficient", c: "attempted" }, {});
    const n = perTopic(test);
    expect(test).toHaveLength(15);
    expect(Object.keys(n).sort()).toEqual(topics);
    expect(n.d!).toBeGreaterThan(n.a!);
    expect(n.c!).toBeGreaterThanOrEqual(n.b!);
    expect(new Set(test.map((q) => q.id)).size).toBe(15);
  });
  it("leaves out written questions", () =>
    expect(
      pickUnitTest([...make("a", 4, "frq"), ...make("a", 4)], {}, {}).every((q) => q.kind === "mcq"),
    ).toBe(true));
  it("prefers unseen questions inside a topic", () => {
    const seen: Seen = Object.fromEntries(
      make("a", 10)
        .slice(0, 5)
        .map((q) => [q.id, { correct: true, at: at(1) }]),
    );
    const test = pickUnitTest(all, {}, seen);
    expect(test.filter((q) => q.topicId === "a").every((q) => !seen[q.id])).toBe(true);
  });
});

describe("course challenge", () => {
  it("has 30 questions split evenly across units", () => {
    const units = ["a", "b", "c"].map((u) => ({ questions: [...make(`${u}1`, 10), ...make(`${u}2`, 10)] }));
    const quiz = pickChallenge(units, {}, {});
    expect(quiz).toHaveLength(30);
    for (const u of ["a", "b", "c"]) expect(quiz.filter((q) => q.topicId[0] === u)).toHaveLength(10);
    expect(quiz.map((q) => q.topicId[0]).join("")).toMatch(/^a+b+c+$/);
  });
  it("takes everything when the course is small", () =>
    expect(pickChallenge([{ questions: make("a", 4) }, { questions: make("b", 5) }], {}, {})).toHaveLength(
      9,
    ));
});

it("shuffles choices for multiple choice only, and keeps all four", () => {
  const orders = choiceOrders([...make("t", 200), ...make("t", 1, "numeric")]);
  expect(Object.keys(orders)).toHaveLength(200);
  expect(Object.values(orders).every((o) => [...o].sort().join("") === "ABCD")).toBe(true);
  expect(new Set(Object.values(orders)).size).toBeGreaterThan(15);
});
