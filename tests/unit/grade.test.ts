import { describe, expect, it } from "vitest";
import type { Question } from "@/lib/content/types";
import { feedback, grade, parseNumber, publicQuestion, selfScorePassed } from "@/lib/practice/grade";

const base = {
  topicId: "c.u.t",
  difficulty: 1,
  skill: "SECRET",
  status: "verified",
  sources: [{ label: "SECRET", kind: "web" }],
} as const;
const mcq = {
  ...base,
  id: "c.u.q1",
  kind: "mcq",
  prompt: "Pick",
  choices: ["A", "B", "C", "D"].map((id) => ({ id, text: `text ${id}`, explanation: `SECRET ${id}` })),
  answer: "C",
  stimulus: {
    type: "text",
    content: "Excerpt",
    source: { label: "Almanac", kind: "primary", locator: "p. 4" },
  },
} as unknown as Question;
const numeric = {
  ...base,
  id: "c.u.q2",
  kind: "numeric",
  prompt: "How many?",
  numeric: { value: 0.2, tolerance: 0.1, unit: "mol" },
  explanation: "SECRET",
} as unknown as Question;
const frq = {
  ...base,
  id: "c.u.q3",
  kind: "frq",
  prompt: "Explain",
  rubric: [{ point: "SECRET one" }, { point: "SECRET two" }],
  explanation: "SECRET",
} as unknown as Question;
const topic = { label: "1.1 T", href: "/t" };

describe("multiple choice", () => {
  it("maps the position on screen back to the original letter", () => {
    expect(grade(mcq, "CADB", { choice: 0 })).toEqual({ correct: true, response: { choice: "C" } });
    expect(grade(mcq, "CADB", { choice: 2 })).toEqual({ correct: false, response: { choice: "D" } });
  });
  it("refuses answers that don't fit", () => {
    expect(grade(mcq, "CADB", { choice: 4 })).toBeNull();
    expect(grade(mcq, "CADB", { value: "1" })).toBeNull();
    expect(grade(frq, "", { text: "x" })).toBeNull();
  });
});

describe("numeric", () => {
  const right = (value: string) => grade(numeric, "", { value })?.correct;
  it("uses the question's tolerance, edges included", () => {
    expect(right("0.2")).toBe(true);
    expect(right("0.3")).toBe(true);
    expect(right("0.1")).toBe(true);
    expect(right("0.301")).toBe(false);
  });
  it("needs an exact match when the tolerance is 0", () => {
    const exact = { ...numeric, numeric: { value: 3, tolerance: 0 } } as Question;
    expect(grade(exact, "", { value: "3.0" })?.correct).toBe(true);
    expect(grade(exact, "", { value: "3.01" })?.correct).toBe(false);
  });
  it.each([
    ["1,200", 1200],
    [" -3.5 ", -3.5],
    ["\u22123", -3],
    [".5", 0.5],
    ["5.", 5],
    ["6.02e23", 6.02e23],
  ])("reads %j", (text, value) => expect(parseNumber(text)).toBe(value));
  it.each(["", "abc", "1,2", "3 mol", "0x10", "Infinity", ".", "e5", "1e999", "--2"])("rejects %j", (text) =>
    expect(parseNumber(text)).toBeNull(),
  );
});

it("a written answer passes at 70%", () => {
  expect(selfScorePassed([true, true, false])).toBe(false);
  expect(selfScorePassed([true, true, true, false])).toBe(true);
  expect(selfScorePassed([])).toBe(false);
});

it("the public view has nothing that gives the answer away", () => {
  for (const q of [mcq, numeric, frq]) {
    const sent = publicQuestion(q, "CADB", "c.u");
    expect(JSON.stringify(sent)).not.toMatch(/SECRET|tolerance|answer|explanation|rubric|c\.u\.t/);
    expect(
      Object.keys(sent).filter(
        (k) => !["id", "unit", "kind", "prompt", "choices", "unitHint", "stimulus"].includes(k),
      ),
    ).toEqual([]);
  }
  expect(JSON.stringify(publicQuestion(numeric, "", "c.u"))).not.toContain("0.2");
  expect(publicQuestion(mcq, "CADB", "c.u").choices).toEqual(["text C", "text A", "text D", "text B"]);
  expect(publicQuestion(mcq, "CADB", "c.u").stimulus?.source).toBe("Almanac, p. 4");
});

describe("feedback", () => {
  it("puts explanations in the order on screen", () => {
    const f = feedback(mcq, "CADB", { correct: false, xp: 0, response: { choice: "D" } }, topic);
    expect(f).toMatchObject({
      chosen: 2,
      answer: 0,
      explanations: ["SECRET C", "SECRET A", "SECRET D", "SECRET B"],
    });
  });
  it("shows the value with its unit", () =>
    expect(feedback(numeric, "", { correct: true, xp: 10, response: { value: "0.2" } }, topic)).toMatchObject(
      { value: "0.2 mol", given: "0.2" },
    ));
  it("survives a question whose type changed after it was answered", () => {
    for (const q of [mcq, numeric, frq])
      for (const response of [null, {}, { choice: "A" }, { value: "2" }, { text: "x", points: [true] }])
        expect(() => feedback(q, "ABCD", { correct: false, xp: 0, response }, topic)).not.toThrow();
  });
});
