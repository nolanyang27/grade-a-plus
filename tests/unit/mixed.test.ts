import { describe, expect, it } from "vitest";
import type { MasteryMap } from "@/lib/learning/mastery";
import { MIXED, pickMixed } from "@/lib/learning/mixed";
import type { Seen } from "@/lib/practice/choose";

const make = (topicId: string, n: number, kind: "mcq" | "numeric" | "frq" = "mcq") =>
  Array.from({ length: n }, (_, i) => ({ id: `${topicId}.${kind}${i}`, topicId, kind }));
type Q = ReturnType<typeof make>[number];
const day = (n: number) => new Date(Date.UTC(2026, 10, n)).toISOString();
const topics = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const all = (ids: string[], level: "attempted" | "familiar" | "proficient" | "mastered"): MasteryMap =>
  Object.fromEntries(ids.map((id) => [id, level]));
const count = (set: Q[], topic: string) => set.filter((q) => q.topicId === topic).length;
const repeats = (set: Q[]) => set.filter((q, i) => i > 0 && q.topicId === set[i - 1]!.topicId).length;
/** Selection is random, so every rule has to hold many times over. */
const often = (check: () => void) => Array.from({ length: 200 }).forEach(check);

describe("who gets one", () => {
  it("nobody with no history, or only one topic", () => {
    const questions = topics(4).flatMap((t) => make(t, 10));
    expect(pickMixed(questions, {}, {})).toEqual([]);
    expect(pickMixed(questions, { t0: "familiar", t1: "not_started" }, {})).toEqual([]);
  });
  it("nobody when only one practiced topic still has questions", () =>
    expect(
      pickMixed([...make("a", 10), ...make("b", 3, "frq")], all(["a", "b", "gone"], "familiar"), {}),
    ).toEqual([]));
  it("uses only practiced topics, and no written questions", () =>
    often(() => {
      const set = pickMixed(
        [...make("a", 8), ...make("a", 3, "frq"), ...make("b", 8, "numeric"), ...make("c", 8)],
        all(["a", "b"], "familiar"),
        {},
      );
      expect(set).toHaveLength(MIXED);
      expect(set.every((q) => q.topicId !== "c" && q.kind !== "frq")).toBe(true);
    }));
});

describe("order", () => {
  it("never repeats a topic back to back, from two topics up to twenty", () => {
    for (const n of [2, 3, 5, 10, 20])
      often(() => {
        const ids = topics(n);
        const set = pickMixed(
          ids.flatMap((t) => make(t, 12)),
          { ...all(ids, "mastered"), t0: "attempted" },
          {},
        );
        expect(set).toHaveLength(MIXED);
        expect(new Set(set.map((q) => q.id)).size).toBe(MIXED);
        expect(repeats(set)).toBe(0);
      });
  });
  it("is shorter when there are few questions, and repeats a topic only once the others run out", () =>
    often(() => {
      expect(pickMixed([...make("a", 3), ...make("b", 2)], all(["a", "b"], "familiar"), {})).toHaveLength(5);
      const lopsided = pickMixed([...make("a", 20), ...make("b", 2)], all(["a", "b"], "familiar"), {});
      expect(lopsided.map((q) => q.topicId).join("")).toBe("ababaaa");
    }));
});

describe("which topics", () => {
  const three = ["a", "b", "c"].flatMap((t) => make(t, 12));
  const same: Seen = Object.fromEntries(three.map((q) => [q.id, { correct: true, at: day(1) }]));
  it("gives a weaker topic more when all were seen at the same time", () => {
    let weak = 0;
    let strong = 0;
    often(() => {
      const set = pickMixed(three, { a: "attempted", b: "mastered", c: "mastered" }, same);
      weak += count(set, "a");
      strong += count(set, "b");
    });
    expect(weak).toBeGreaterThan(strong * 1.3);
  });
  it("gives a topic not seen for longest more when levels match, including when all are mastered", () => {
    const seen: Seen = {
      "a.mcq0": { correct: true, at: day(1) },
      "b.mcq0": { correct: true, at: day(20) },
      "c.mcq0": { correct: true, at: day(29) },
    };
    for (const level of ["attempted", "mastered"] as const)
      often(() => {
        const set = pickMixed(three, all(["a", "b", "c"], level), seen);
        expect(set).toHaveLength(MIXED);
        expect(count(set, "a")).toBeGreaterThan(count(set, "c"));
        expect(count(set, "c")).toBeGreaterThan(0);
      });
  });
  it("goes by the latest question seen in a topic, not the oldest", () => {
    const ids = topics(11);
    const questions = ids.flatMap((t) => make(t, 4));
    const seen: Seen = Object.fromEntries(
      questions.map((q, i) => [q.id, { correct: true, at: day((i % 4) + 1) }]),
    );
    seen["t3.mcq0"] = { correct: true, at: day(28) };
    often(() => expect(count(pickMixed(questions, all(ids, "familiar"), seen), "t3")).toBe(0));
  });
});

describe("set after set", () => {
  it("comes around to every topic, weak or mastered, and uses up new questions before old ones", () => {
    const ids = topics(20);
    const questions = ids.flatMap((t) => make(t, 2));
    const mastery = { ...all(ids, "mastered"), ...all(ids.slice(0, 8), "attempted") };
    for (let run = 0; run < 50; run++) {
      const seen: Seen = {};
      const asked: string[] = [];
      for (let n = 1; n <= 10; n++)
        for (const q of pickMixed(questions, mastery, seen)) {
          // A question that was just right comes back only when its topic has nothing else.
          if (seen[q.id]) expect(questions.every((o) => o.topicId !== q.topicId || seen[o.id])).toBe(true);
          seen[q.id] = { correct: true, at: day(n) };
          asked.push(q.topicId);
        }
      expect(new Set(asked).size).toBe(ids.length);
    }
  });
});
