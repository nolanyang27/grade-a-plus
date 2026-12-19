import { describe, expect, it } from "vitest";
import { checkBank, oddsOfAtLeast } from "@/lib/content/bank";

type Letter = "A" | "B" | "C" | "D";
type Make = { answer?: Letter; right?: number; wrong?: number; difficulty?: 1 | 2 | 3; terms?: string[] };
const LETTERS = ["A", "B", "C", "D"] as const;
/** Choices are 20 characters long unless the test says otherwise. */
const ask = (i: number, { answer, right = 20, wrong = 20, difficulty = 2, terms }: Make = {}) => {
  const key = answer ?? LETTERS[i % 4]!;
  return {
    id: `c.u1.q${i}`,
    topic: "t",
    kind: "mcq" as const,
    prompt: "?",
    choices: LETTERS.map((id) => ({ id, text: "x".repeat(id === key ? right : wrong), explanation: "." })),
    answer: key,
    difficulty,
    terms,
    sources: [],
    status: "verified" as const,
  };
};
const bank = (n: number, make: (i: number) => Make = () => ({})) =>
  Array.from({ length: n }, (_, i) => ask(i, make(i)));
const problems = (questions: ReturnType<typeof bank>) => checkBank(questions, [], 0).problems.join("\n");
const hints = (questions: ReturnType<typeof bank>) => checkBank(questions, [], 0).hints.join("\n");

it("works out odds for 1 in 4", () => {
  expect(oddsOfAtLeast(0, 10)).toBeCloseTo(1);
  expect(oddsOfAtLeast(1, 1)).toBeCloseTo(0.25);
  expect(oddsOfAtLeast(2, 2)).toBeCloseTo(0.0625);
  expect(oddsOfAtLeast(1, 4)).toBeCloseTo(1 - 0.75 ** 4);
  expect(oddsOfAtLeast(3, 2)).toBe(0);
  expect(oddsOfAtLeast(0, 400)).toBeCloseTo(1);
});

it("says nothing about an even bank or an empty one", () => {
  for (const n of [0, 1, 2, 3, 4, 8, 20, 60])
    expect(checkBank(bank(n), [], 0)).toEqual({ problems: [], hints: [] });
});

describe("answer letters", () => {
  it("fails when one letter is the answer far too often", () =>
    expect(problems(bank(20, (i) => (i < 12 ? { answer: "C" } : {})))).toContain(
      "C is the right answer for 14 of 20",
    ));
  it("fails when a letter is never the answer in a bank of any size", () => {
    const noD = (n: number) => problems(bank(n, (i) => ({ answer: LETTERS[i % 3]! })));
    expect(noD(30)).toContain("D is the right answer for 0 of 30");
    expect(noD(12)).toBe("");
  });
  it("warns when it's lopsided but could be luck", () => {
    const some = bank(10, (i) => (i < 5 ? { answer: "A" } : { answer: LETTERS[1 + (i % 3)]! }));
    expect(problems(some)).toBe("");
    expect(hints(some)).toContain("A is the right answer for 5 of 10");
  });
});

describe("answer length", () => {
  it("fails when the right answer is the longest far too often, and lists which", () => {
    const some = problems(bank(20, (i) => (i < 12 ? { right: 22 } : {})));
    expect(some).toContain("the longest choice in 12 of 20 questions: q0, q1");
    expect(some).not.toContain("q12");
  });
  it("only warns at 11 of 20", () => {
    const some = bank(20, (i) => (i < 11 ? { right: 22 } : {}));
    expect(problems(some)).toBe("");
    expect(hints(some)).toContain("11 of 20");
  });
  it("doesn't count a tie as longest", () => expect(hints(bank(20))).toBe(""));
  it("fails a single right answer that stands out", () => {
    expect(problems(bank(1, () => ({ right: 45, wrong: 30 })))).toContain(
      "q0: the right answer is much longer",
    );
    expect(problems(bank(1, () => ({ right: 44, wrong: 30 })))).toBe("");
    // Twice as long, but "Six" against "Eleven" gives nothing away.
    expect(problems(bank(1, () => ({ right: 12, wrong: 6 })))).toBe("");
  });
});

describe("difficulty", () => {
  it("allows a quarter at difficulty 1, and two in a tiny bank", () => {
    const easy = (n: number, of: number) => problems(bank(of, (i) => (i < n ? { difficulty: 1 } : {})));
    expect(easy(2, 2)).toBe("");
    expect(easy(3, 3)).toContain("3 of 3 questions are difficulty 1: q0, q1, q2");
    expect(easy(5, 20)).toBe("");
    expect(easy(6, 20)).toContain("6 of 20");
  });
});

describe("terms and cards", () => {
  it("lists every term no question tests", () => {
    const terms = ["a", "b", "c"].map((id) => ({ id }));
    const check = (tested: string[]) =>
      checkBank(
        bank(1, () => ({ terms: tested })),
        terms,
        0,
      ).problems.join();
    expect(check(["b"])).toContain("no question tests these 2 terms: a, c");
    expect(check(["a", "b", "c"])).toBe("");
    expect(checkBank([], terms, 0).problems.join()).toContain("a, b, c");
  });
  it("warns when extra cards are more than a quarter of the deck", () => {
    const deck = (terms: number, extra: number) =>
      checkBank(
        bank(1, () => ({ terms: Array.from({ length: terms }, (_, i) => `t${i}`) })),
        Array.from({ length: terms }, (_, i) => ({ id: `t${i}` })),
        extra,
      );
    expect(deck(1, 2)).toEqual({ problems: [], hints: [] });
    expect(deck(12, 4).hints).toEqual([]);
    expect(deck(12, 5)).toMatchObject({
      problems: [],
      hints: [expect.stringContaining("5 of 17 flashcards")],
    });
  });
});

it("luck almost never fails an honest bank, at any size", () => {
  // A fixed sequence, so this test gives the same answer every time.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of [1, 3, 5, 8, 12, 20, 30, 60, 120]) {
    let failed = 0;
    for (let round = 0; round < 1000; round++) {
      const some = bank(n, () => ({
        answer: LETTERS[Math.floor(random() * 4)]!,
        ...(random() < 0.25 ? { right: 22 } : {}),
      }));
      if (problems(some)) failed++;
    }
    expect(failed, `${n} questions`).toBeLessThanOrEqual(10);
  }
});
