import { describe, expect, it } from "vitest";
import {
  allocate,
  byPreference,
  choiceOrders,
  dailyOrders,
  pickChallenge,
  pickDaily,
  pickTopicQuiz,
  pickUltra,
  pickUnitTest,
  pickWeekly,
  type Seen,
} from "@/lib/practice/choose";

const make = (
  topicId: string,
  n: number,
  kind: "mcq" | "numeric" | "frq" = "mcq",
  difficulty: 1 | 2 | 3 = 2,
) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${topicId}.${kind}${difficulty}-${i}`,
    topicId,
    kind,
    difficulty,
  }));
/** One topic with `n` questions at each difficulty. */
const mixed = (topicId: string, n: number) => ([1, 2, 3] as const).flatMap((d) => make(topicId, n, "mcq", d));
type Q = ReturnType<typeof make>[number];
const seenAs = (questions: Q[], correct: boolean, day = 1): Seen =>
  Object.fromEntries(questions.map((q) => [q.id, { correct, at: at(day) }]));
const levels = (list: Q[]) => [1, 2, 3].map((d) => list.filter((q) => q.difficulty === d).length);
/** Selection is random, so every rule has to hold many times over. */
const often = (check: () => void) => Array.from({ length: 100 }).forEach(check);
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
    const seen = { "t.frq2-0": { correct: true, at: at(1) } };
    expect(
      pickTopicQuiz([...make("t", 1, "frq"), ...make("t", 10)], seen).some((q) => q.kind === "frq"),
    ).toBe(false);
    expect(pickTopicQuiz([...make("t", 1, "frq"), ...make("t", 5)], seen)).toHaveLength(6);
  });
  it("takes the hardest new questions first", () =>
    often(() => {
      expect(levels(pickTopicQuiz(mixed("t", 4), {}))).toEqual([0, 2, 4]);
      expect(levels(pickTopicQuiz(mixed("t", 1), {}))).toEqual([1, 1, 1]);
    }));
  it("takes an easy new question over a hard one they missed, and a missed one over a hard one they know", () =>
    often(() => {
      const [easy, missed, known] = [make("t", 2, "mcq", 1), make("t", 2, "mcq", 2), make("t", 9, "mcq", 3)];
      const quiz = pickTopicQuiz([...known, ...missed, ...easy], {
        ...seenAs(known, true),
        ...seenAs(missed, false, 9),
      });
      for (const q of [...easy, ...missed]) expect(quiz).toContain(q);
      expect(quiz).toHaveLength(6);
    }));
  it("takes the hardest of the ones they missed", () =>
    often(() => {
      const all = mixed("t", 4);
      expect(levels(pickTopicQuiz(all, seenAs(all, false)))).toEqual([0, 2, 4]);
    }));
  it("rotates once everything is known, and leaves easy ones for last", () =>
    often(() => {
      const [old, recent] = [make("t", 6, "mcq", 2), make("t", 6, "mcq", 3)];
      const easy = make("t", 3, "mcq", 1);
      const seen = { ...seenAs(old, true, 2), ...seenAs(recent, true, 9), ...seenAs(easy, true, 1) };
      expect(new Set(pickTopicQuiz([...easy, ...recent, ...old], seen))).toEqual(new Set(old));
    }));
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
  it("uses up a lower tier everywhere before touching a higher one", () =>
    expect(
      allocate(
        [
          { size: 9, weight: 5, tier: (given) => (given < 2 ? 0 : 1) },
          { size: 9, weight: 1, tier: (given) => (given < 4 ? 0 : 1) },
        ],
        8,
      ),
    ).toEqual([4, 4]));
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
  it("has 30 different questions the first time and 25 after that", () =>
    often(() => {
      for (const [next, size] of [
        [false, 30],
        [true, 25],
      ] as const) {
        const test = pickUnitTest(all, {}, {}, next);
        expect(new Set(test.map((q) => q.id)).size).toBe(size);
        expect(test).toHaveLength(size);
      }
    }));
  it("covers every topic and gives weaker ones more", () =>
    often(() => {
      for (const next of [false, true]) {
        const n = perTopic(
          pickUnitTest(all, { a: "mastered", b: "proficient", c: "familiar" }, {}, next, 15),
        );
        expect(Object.keys(n).sort()).toEqual(topics);
        expect(n.d!).toBeGreaterThan(n.a!);
        expect(n.c!).toBeGreaterThanOrEqual(n.b!);
      }
    }));
  it("uses what exists when the bank is small", () => {
    for (const next of [false, true]) {
      expect(pickUnitTest(make("a", 3), {}, {}, next)).toHaveLength(3);
      expect(pickUnitTest([...make("a", 1), ...make("b", 1, "mcq", 1)], {}, {}, next)).toHaveLength(2);
      expect(pickUnitTest([], {}, {}, next)).toEqual([]);
    }
    expect(pickUnitTest(make("a", 27), {}, {})).toHaveLength(27);
    expect(pickUnitTest(make("a", 27), {}, {}, true)).toHaveLength(25);
  });
  it("works with one topic, and takes its hardest", () =>
    often(() => {
      expect(levels(pickUnitTest(mixed("a", 12), {}, {}))).toEqual([6, 12, 12]);
      expect(levels(pickUnitTest(mixed("a", 20), {}, {}))).toEqual([0, 10, 20]);
    }));
  it("the first one uses every hard question before a medium one, and easy ones only to fill up", () =>
    often(() => {
      const bank = [...mixed("a", 4), ...make("b", 20, "mcq", 2), ...make("c", 6, "mcq", 3)];
      expect(levels(pickUnitTest(bank, { a: "mastered" }, {}))).toEqual([0, 20, 10]);
      expect(levels(pickUnitTest(bank.slice(0, -6).concat(make("c", 4, "mcq", 2)), {}, {}))).toEqual([
        0, 26, 4,
      ]);
      expect(levels(pickUnitTest([...make("a", 9, "mcq", 1), ...make("b", 28, "mcq", 3)], {}, {}))).toEqual([
        2, 0, 28,
      ]);
    }));
  it("still covers a topic that has only easy questions", () =>
    often(() => {
      const bank = [...make("easy", 5, "mcq", 1), ...make("b", 40, "mcq", 3)];
      for (const next of [false, true])
        expect(perTopic(pickUnitTest(bank, { easy: "mastered" }, {}, next)).easy).toBe(1);
    }));
  it("later ones take what they missed and haven't seen before what they know", () =>
    often(() => {
      const [known, missed, fresh] = [make("a", 30, "mcq", 3), make("b", 6, "mcq", 1), make("b", 15)];
      const seen = { ...seenAs(known, true), ...seenAs(missed, false) };
      const test = pickUnitTest([...known, ...missed, ...fresh], {}, seen, true);
      for (const q of [...missed, ...fresh]) expect(test).toContain(q);
      expect(test).toHaveLength(25);
    }));
  it("later ones keep room for new questions after a lot of misses", () =>
    often(() => {
      const [missed, fresh] = [make("a", 30, "mcq", 3), make("a", 30, "mcq", 2)];
      const test = pickUnitTest([...missed, ...fresh], {}, seenAs(missed, false), true);
      expect(levels(test)).toEqual([0, 12, 13]);
    }));
  it("later ones bring in easy questions last", () =>
    often(() => {
      const [known, easy] = [make("a", 20, "mcq", 2), make("a", 20, "mcq", 1)];
      expect(levels(pickUnitTest([...easy, ...known], {}, seenAs(known, true), true))).toEqual([5, 20, 0]);
    }));
  it("works when they've seen every question, oldest first", () =>
    often(() => {
      const [old, recent] = [make("a", 25), make("a", 25, "mcq", 3)];
      const seen = { ...seenAs(old, true, 1), ...seenAs(recent, true, 9) };
      expect(new Set(pickUnitTest([...recent, ...old], {}, seen, true))).toEqual(new Set(old));
      expect(pickUnitTest(all, {}, seenAs(all, true), true)).toHaveLength(25);
      expect(pickUnitTest(all, {}, seenAs(all, false))).toHaveLength(30);
    }));
  it("leaves out written questions", () =>
    expect(
      pickUnitTest([...make("a", 4, "frq"), ...make("a", 4)], {}, {}).every((q) => q.kind === "mcq"),
    ).toBe(true));
  it("prefers unseen questions of the same difficulty inside a topic", () => {
    const seen: Seen = Object.fromEntries(
      make("a", 10)
        .slice(0, 5)
        .map((q) => [q.id, { correct: true, at: at(1) }]),
    );
    for (const next of [false, true])
      expect(pickUnitTest(all, {}, seen, next, 15).every((q) => q.topicId !== "a" || !seen[q.id])).toBe(true);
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

describe("ultra hard mode", () => {
  it("is the hardest twenty, with easier ones only to fill it", () =>
    often(() => {
      expect(levels(pickUltra(mixed("t", 30), {}))).toEqual([0, 0, 20]);
      expect(levels(pickUltra(mixed("t", 12), {}))).toEqual([0, 8, 12]);
    }));
  it("leaves out written answers and starts with new questions", () => {
    const hard = make("t", 30, "mcq", 3);
    const picked = pickUltra([...hard, ...make("t", 5, "frq", 3)], seenAs(hard.slice(0, 10), true));
    expect(picked.map((q) => q.id).sort()).toEqual(
      hard
        .slice(10)
        .map((q) => q.id)
        .sort(),
    );
  });
});

describe("the weekly challenge", () => {
  const pool = [...mixed("a", 10), ...make("b", 5, "frq")];
  const ids = (monday: string, course = "c", questions = pool) =>
    pickWeekly(course, questions, monday).map((q) => q.id);
  it("is the same ten for everyone all week, whatever order the questions come in", () => {
    expect(ids("2026-12-14")).toHaveLength(10);
    expect(ids("2026-12-14", "c", [...pool].reverse())).toEqual(ids("2026-12-14"));
  });
  it("repeats nothing until every question has had a turn, and skips the easiest and written ones", () => {
    const two = [...ids("2026-12-14"), ...ids("2026-12-21")];
    expect(new Set(two).size).toBe(20);
    expect(two.some((id) => id.includes("mcq1") || id.includes("frq"))).toBe(false);
  });
  it("is different in each course", () => expect(ids("2026-12-14", "d")).not.toEqual(ids("2026-12-14")));
  it("is short when the course is", () => {
    expect(pickWeekly("c", make("a", 3), "2026-12-14")).toHaveLength(3);
    expect(pickWeekly("c", [], "2026-12-14")).toEqual([]);
  });
});

describe("the question of the day", () => {
  const course = (id: string, count = 8) => ({ id, questions: make(id, count) });
  const day = (i: number) => new Date(Date.parse("2026-12-20") + i * 86_400_000).toISOString().slice(0, 10);
  it("is the same for everyone, whatever order things come in", () => {
    const { id, questions } = course("a");
    const picked = pickDaily([course("a")], day(0));
    expect(pickDaily([{ id, questions: [...questions].reverse() }], day(0))).toEqual(picked);
    const both = [course("a"), course("b")];
    expect(pickDaily([...both].reverse(), day(0))).toEqual(pickDaily(both, day(0)));
  });
  it("repeats nothing until every question has had a day", () => {
    const ids = Array.from({ length: 8 }, (_, i) => pickDaily([course("a")], day(i))!.id);
    expect(new Set(ids).size).toBe(8);
  });
  it("takes turns between courses, and skips ones with no questions", () => {
    const from = (i: number) => pickDaily([course("a"), course("b"), course("c", 0)], day(i))!.id[0];
    expect(new Set([from(0), from(1)])).toEqual(new Set(["a", "b"]));
    expect(from(2)).toBe(from(0));
  });
  it("reaches every question in each pool when pools take turns", () => {
    const pools = [course("a", 6), course("b", 6), course("school", 6)];
    const ids = Array.from({ length: 18 }, (_, i) => pickDaily(pools, day(i))!.id);
    expect(new Set(ids).size).toBe(18);
  });
  it("is only multiple choice with nothing to read first", () => {
    const stimulus = { type: "text" as const, content: "", source: "" };
    const long = make("a", 2).map((q) => ({ ...q, stimulus }));
    expect(pickDaily([{ id: "a", questions: [...long, ...make("a", 2, "numeric")] }], day(0))).toBeNull();
    expect(pickDaily([], day(0))).toBeNull();
  });
  it("keeps one order of choices for a student all day", () => {
    const [q] = make("a", 1);
    const order = dailyOrders(q!, "student", day(0));
    expect(dailyOrders(q!, "student", day(0))).toEqual(order);
    expect([...order[q!.id]!].sort().join("")).toBe("ABCD");
    const others = Array.from({ length: 20 }, (_, i) => dailyOrders(q!, `s${i}`, day(0))[q!.id]);
    expect(new Set(others).size).toBeGreaterThan(5);
  });
});
