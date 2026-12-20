import { beforeAll, describe, expect, it } from "vitest";
import { compile } from "@/lib/content/compile";
import type { Unit } from "@/lib/content/types";
import { GAMES, GAME_IDS, type GameId } from "@/lib/play/games";
import { deal, finish, move, supported, view, type Round, type RoundOf } from "@/lib/play/round";

let history: Unit;
let science: Unit;
beforeAll(() => {
  const { courses, errors } = compile([{ dir: "content/_fixtures", isFixture: true }], "public");
  expect(errors).toEqual([]);
  [history, science] = courses[0]!.units as [Unit, Unit];
});

/** A repeatable random source. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const dealt = <G extends GameId>(unit: Unit, game: G, seed = 7) =>
  deal(unit, game, seeded(seed)) as RoundOf<G>;
const seeds = Array.from({ length: 40 }, (_, i) => i + 1);

/** Plays moves 1 second apart and returns the round afterwards. */
function play(round: Round, moves: [number, number][], gap = 1000): Round {
  return moves.reduce((r, [a, b], i) => {
    const next = move(r, a, b, (i + 1) * gap);
    if ("error" in next) throw new Error(next.error);
    return next.round;
  }, round);
}
const perfectMatch = (r: RoundOf<"match">) => r.answer.map((d, t): [number, number] => [t, d]);

describe("which games a unit supports", () => {
  it("history has all four, science without categories has three", () => {
    expect(supported(history)).toEqual([...GAME_IDS]);
    expect(supported(science)).toEqual(["match", "recall", "order"]);
  });
  it("needs 6 terms for Match and 8 for Speed recall", () => {
    expect(supported({ ...science, processes: [], terms: science.terms.slice(0, 7) })).toEqual(["match"]);
    expect(supported({ ...science, processes: [], terms: science.terms.slice(0, 5) })).toEqual([]);
  });
  it("needs 6 steps or 6 datable events for Order it", () => {
    const steps = science.processes[0]!.steps;
    const bare = { ...science, terms: [] };
    expect(
      supported({ ...bare, processes: [{ ...science.processes[0]!, steps: steps.slice(0, 5) }] }),
    ).toEqual([]);
    expect(supported({ ...bare, processes: [], timeline: history.timeline.slice(0, 5) })).toEqual([]);
    expect(supported({ ...bare, processes: [], timeline: history.timeline.slice(0, 6) })).toEqual(["order"]);
  });
  it("needs 10 items for Sort it, and an item listed twice doesn't count", () => {
    const [set] = history.categories!;
    const bare = { ...history, terms: [], timeline: [] };
    expect(supported({ ...bare, categories: [{ ...set!, items: set!.items.slice(0, 9) }] })).toEqual([]);
    const twice = [...set!.items.slice(0, 9), { ...set!.items[0]!, bucket: "Workers" }];
    expect(supported({ ...bare, categories: [{ ...set!, items: twice }] })).toEqual([]);
  });
  it("deals nothing for a game the unit can't support", () => expect(deal(science, "sort")).toBeNull());
});

describe("dealing", () => {
  it("Match: 6 pairs whose answer key is right", () => {
    for (const seed of seeds) {
      const r = dealt(history, "match", seed);
      expect(new Set(r.terms).size).toBe(6);
      r.terms.forEach((term, i) =>
        expect(history.terms.find((t) => t.term === term)!.definition).toBe(r.definitions[r.answer[i]!]),
      );
    }
  });
  it("uses only must-know terms once there are enough of them", () => {
    const terms = Array.from({ length: 30 }, (_, i) => ({
      ...history.terms[0]!,
      ...{ id: `t${i}`, term: `Term ${i}`, definition: `Definition ${i}`, mustKnow: i < 20 },
    }));
    const minor = new Set(terms.slice(20).map((t) => t.term));
    for (const seed of seeds)
      for (const term of dealt({ ...history, terms }, "match", seed).terms) expect(minor).not.toContain(term);
  });
  it("Speed recall: 4 different options, one right, and no definition twice in a row", () => {
    for (const seed of seeds) {
      const r = dealt(history, "recall", seed);
      expect(r.questions).toHaveLength(40);
      r.questions.forEach((q, i) => {
        expect(new Set(q.options).size).toBe(4);
        expect(history.terms.find((t) => t.definition === q.definition)!.term).toBe(q.options[q.answer]);
        expect(q.definition).not.toBe(r.questions[i - 1]?.definition);
      });
    }
  });
  it("Speed recall: options are the closest in length", () => {
    const terms = history.terms.map((t, i) => ({ ...t, term: i < 4 ? `aaaa${i}` : `${"b".repeat(30)}${i}` }));
    const r = deal({ ...history, terms }, "recall", seeded(3)) as RoundOf<"recall">;
    for (const q of r.questions.filter((q) => q.options[q.answer]!.startsWith("a")))
      expect(q.options.filter((o) => o.startsWith("a"))).toHaveLength(4);
  });
  it("Order it: 6 items, never already in order, key is right", () => {
    for (const seed of seeds) {
      const r = dealt(history, "order", seed);
      expect(r.items).toHaveLength(6);
      const right = r.answer.map((i) => history.timeline.find((e) => e.label === r.items[i])!.sort);
      expect(right).toEqual([...right].sort((a, b) => a - b));
      expect(r.answer).not.toEqual([0, 1, 2, 3, 4, 5]);
      const steps = dealt(science, "order", seed);
      expect(steps.answer.map((i) => steps.items[i])).toEqual(science.processes[0]!.steps);
    }
  });
  it("Order it: never deals two events whose order can't be told from their dates", () => {
    const event = (id: string, date: string, sort: number) => ({ id, date, sort, label: id, topicId: "t" });
    const timeline = [
      event("a", "1850", 1850),
      event("b", "1850-09-18", 1850.7),
      event("c", "1851-02", 1851.08),
      event("d", "1851-02-03", 1851.09),
      ...[1860, 1861, 1862, 1863].map((y) => event(`y${y}`, `${y}`, y)),
    ];
    for (const seed of seeds) {
      const { items } = deal({ ...history, timeline }, "order", seeded(seed)) as RoundOf<"order">;
      expect(items.includes("a") && items.includes("b")).toBe(false);
      expect(items.includes("c") && items.includes("d")).toBe(false);
    }
  });
  it("Order it: a vague date is dropped so the exact ones around it still count", () => {
    const at = (date: string, sort: number) => ({ id: date, date, sort, label: date, topicId: "t" });
    const months = ["02", "03", "04", "05", "06", "07"].map((m, i) => at(`1850-${m}`, 1850.1 + i / 10));
    const unit = { ...history, terms: [], categories: [], timeline: [at("1850", 1850), ...months] };
    expect(supported(unit)).toEqual(["order"]);
    for (const seed of seeds) expect(dealt(unit, "order", seed).items).not.toContain("1850");
  });
  it("Sort it: 10 items with the right category", () => {
    const r = dealt(history, "sort");
    const set = history.categories![0]!;
    expect(r.items).toHaveLength(10);
    r.items.forEach((text, i) =>
      expect(set.items.find((x) => x.text === text)!.bucket).toBe(r.buckets[r.answer[i]!]),
    );
  });
  it("finds the flashcards an item is about by the terms it names", () => {
    const r = dealt(history, "order", 1);
    const all = Object.fromEntries(
      seeds.flatMap((s) => {
        const d = dealt(history, "order", s);
        return d.items.map((text, i) => [text, d.cards[i]]);
      }),
    );
    expect(r.cards).toHaveLength(6);
    expect(all["The Toll War closes the Osk River"]!.sort()).toEqual([
      "sample-course.u1.term.osk-river",
      "sample-course.u1.term.toll-war",
    ]);
    expect(all["Six salt towns are counted in the first census"]).toEqual([]);
  });
});

describe("what the browser gets", () => {
  it("no answer key, no card ids, no move history", () => {
    for (const game of GAME_IDS) {
      const text = JSON.stringify(view(dealt(history, game)));
      for (const secret of ["answer", "cards", "moves", "sample-course.", "dates"])
        expect(text).not.toContain(secret);
    }
  });
  it("Match definitions aren't in the same order as the terms", () => {
    const same = seeds.filter((s) => dealt(history, "match", s).answer.every((d, t) => d === t));
    expect(same.length).toBeLessThan(4);
  });
});

describe("moves", () => {
  it("Match: says right or wrong, and records both", () => {
    const r = dealt(history, "match");
    const wrong = move(r, 0, r.answer[1]!, 1000);
    expect(wrong).toMatchObject({ correct: false, round: { moves: [{ ms: 1000 }] } });
    expect(move(r, 0, r.answer[0]!, 1000)).toMatchObject({ correct: true });
  });
  it("Match: a resend of the last move isn't counted twice", () => {
    const r = dealt(history, "match");
    const once = play(r, [[0, r.answer[1]!]]);
    expect(move(once, 0, r.answer[1]!, 1001)).toEqual({ correct: false, round: once });
  });
  it("Match: a matched card can't be played again", () => {
    const r = dealt(history, "match");
    const once = play(r, [[0, r.answer[0]!]]);
    expect(move(once, 1, r.answer[0]!, 5000)).toEqual({ error: "bad" });
    expect(move(once, 0, r.answer[1]!, 5000)).toEqual({ error: "bad" });
  });
  it("Speed recall: in order only, reveals the answer, and the first answer stands", () => {
    const r = dealt(history, "recall");
    const right = r.questions[0]!.answer;
    const wrong = (right + 1) % 4;
    const once = move(r, 0, wrong, 1000);
    expect(once).toMatchObject({ correct: false, answer: right });
    if ("error" in once) throw new Error();
    expect(move(once.round, 0, right, 3000)).toEqual({ correct: false, answer: right, round: once.round });
    expect(move(r, 1, 0, 1000)).toEqual({ error: "bad" });
  });
  it("refuses a move under 300 ms after the start or the last move", () => {
    const r = dealt(history, "recall");
    expect(move(r, 0, 0, 299)).toEqual({ error: "fast" });
    const once = play(r, [[0, 0]]);
    expect(move(once, 1, 0, 1299)).toEqual({ error: "fast" });
    expect(move(once, 1, 0, 1300)).not.toHaveProperty("error");
  });
  it("refuses a move more than 5 seconds after time is up", () => {
    const r = dealt(history, "recall");
    expect(move(r, 0, 0, 65_000)).not.toHaveProperty("error");
    expect(move(r, 0, 0, 65_001)).toEqual({ error: "late" });
  });
  it("refuses cards that don't exist, and games that aren't checked live", () => {
    const r = dealt(history, "match");
    expect(move(r, 6, 0, 1000)).toEqual({ error: "bad" });
    expect(move(r, 0, -1, 1000)).toEqual({ error: "bad" });
    expect(move(dealt(history, "recall"), 0, 4, 1000)).toEqual({ error: "bad" });
    expect(move(dealt(history, "sort"), 0, 0, 1000)).toEqual({ error: "bad" });
  });
});

describe("grading", () => {
  it("Match: 10 a pair, minus 5 a miss. Time left adds to the score, never to XP", () => {
    const r = dealt(history, "match");
    const clean = play(r, perfectMatch(r));
    expect(finish(clean, [], 45_000)).toMatchObject({
      score: 90,
      worth: 60,
      correct: 6,
      total: 6,
      missed: [],
    });
    expect(finish(clean, [], 180_000)).toMatchObject({ score: 60, worth: 60 });
    const miss = play(r, [[0, r.answer[1]!], ...perfectMatch(r)]);
    const result = finish(miss, [], 45_000);
    expect(result).toMatchObject({
      score: 85,
      missed: [{ text: r.definitions[r.answer[0]!], answer: r.terms[0] }],
    });
  });
  it("Match: an unfinished round gets no time bonus, and what's left counts as missed", () => {
    const r = dealt(history, "match");
    const two = play(r, perfectMatch(r).slice(0, 2));
    expect(finish(two, [], 10_000)).toMatchObject({
      score: 20,
      correct: 2,
      missed: { length: 4 },
      cards: { length: 4 },
    });
  });
  it("Match: the score never goes below zero", () => {
    const r = dealt(history, "match");
    const misses = [1, 2, 3, 4, 5].map((i): [number, number] => [0, r.answer[i]!]);
    expect(finish(play(r, misses), [], 10_000)).toMatchObject({ score: 0, worth: 0 });
  });
  it("Speed recall: 10 each, 5 more from the third in a row, minus 5 a miss", () => {
    const r = dealt(history, "recall");
    const right = (n: number): [number, number][] => r.questions.slice(0, n).map((q, i) => [i, q.answer]);
    expect(finish(play(r, right(2)), [], 60_000)).toMatchObject({ score: 20, worth: 10 });
    expect(finish(play(r, right(5)), [], 60_000)).toMatchObject({
      score: 65,
      worth: 33,
      correct: 5,
      total: 5,
    });
    const q = r.questions[5]!;
    const broken = play(r, [...right(5), [5, (q.answer + 1) % 4]]);
    expect(finish(broken, [], 60_000)).toMatchObject({
      score: 60,
      total: 6,
      missed: [{ text: q.definition, answer: q.options[q.answer] }],
      cards: { length: 1 },
    });
    expect(finish(play(r, right(40)), [], 60_000)).toMatchObject({ score: 590, worth: 100, limit: "round" });
    expect(finish(play(r, right(5)), [], 60_000)).toMatchObject({ limit: null });
  });
  it("Speed recall: always guessing the same spot earns next to nothing", () => {
    const average =
      seeds.reduce((sum, seed) => {
        const r = dealt(history, "recall", seed);
        const result = finish(
          play(
            r,
            r.questions.map((_, i): [number, number] => [i, 0]),
          ),
          [],
          60_000,
        );
        return sum + ("error" in result ? 0 : result.worth);
      }, 0) / seeds.length;
    expect(average).toBeLessThan(15);
  });
  it("Order it: 10 for each one in order with the others, 40 more for all six, and shows the real order", () => {
    const r = dealt(history, "order");
    expect(finish(r, r.answer, 20_000)).toMatchObject({ score: 100, worth: 100, correct: 6, missed: [] });
    const [a, b, ...rest] = r.answer as [number, number, ...number[]];
    const swapped = finish(r, [b, a, ...rest], 20_000);
    expect(swapped).toMatchObject({ score: 50, correct: 5, misses: 1 });
    if ("error" in swapped) throw new Error();
    expect(swapped.order!.filter((o) => o.placed)).toHaveLength(1);
    expect(swapped.order!.map((o) => o.text)).toEqual(r.answer.map((i) => r.items[i]));
    expect(swapped.order![0]!.date).toBe(history.timeline.find((e) => e.label === r.items[a])!.date);
  });
  it("Order it: one item in the wrong place costs one item, however far off it is", () => {
    const r = dealt(history, "order");
    for (let from = 0; from < 6; from++)
      for (let to = 0; to < 6; to++) {
        if (from === to) continue;
        const given = r.answer.filter((_, i) => i !== from);
        given.splice(to, 0, r.answer[from]!);
        const result = finish(r, given, 20_000);
        expect(result).toMatchObject({ score: 50, correct: 5, misses: 1 });
        // Moved more than one place, there's no doubt which one it was.
        if ("error" in result || Math.abs(from - to) === 1) continue;
        expect(result.order!.map((o) => o.placed)).toEqual(
          [0, 1, 2, 3, 4, 5].map((i) => (i === from ? to + 1 : undefined)),
        );
        expect(result.cards.toSorted()).toEqual(r.cards[r.answer[from]!]!.toSorted());
      }
    expect(finish(r, [...r.answer].reverse(), 20_000)).toMatchObject({ score: 10, correct: 1, misses: 5 });
  });
  it("Sort it: 10 for each right, minus 5 for each wrong, nothing for one left out", () => {
    const r = dealt(history, "sort");
    expect(finish(r, r.answer, 20_000)).toMatchObject({ score: 100, correct: 10 });
    const some = [...r.answer];
    some[0] = (some[0]! + 1) % 3;
    some[1] = -1;
    expect(finish(r, some, 20_000)).toMatchObject({
      score: 75,
      correct: 8,
      missed: [
        { text: r.items[0], answer: r.buckets[r.answer[0]!] },
        { text: r.items[1], answer: r.buckets[r.answer[1]!] },
      ],
    });
  });
  it("refuses answers that aren't possible", () => {
    const order = dealt(history, "order");
    for (const bad of [[], [0, 1, 2, 3, 4], [0, 0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 6], [0, 1, 2, 3, 4, -1]])
      expect(finish(order, bad, 20_000)).toEqual({ error: "bad" });
    const sort = dealt(history, "sort");
    for (const bad of [[], Array(9).fill(0), Array(11).fill(0), Array(10).fill(3), Array(10).fill(-2)])
      expect(finish(sort, bad, 20_000)).toEqual({ error: "bad" });
    expect(finish(dealt(history, "match"), [1], 20_000)).toEqual({ error: "bad" });
  });
  it("refuses impossible timing: under 300 ms an item, or over the limit plus 5 seconds", () => {
    const order = dealt(history, "order");
    expect(finish(order, order.answer, 1799)).toEqual({ error: "fast" });
    expect(finish(order, order.answer, 1800)).not.toHaveProperty("error");
    const sort = dealt(history, "sort");
    expect(finish(sort, sort.answer, 2999)).toEqual({ error: "fast" });
    for (const game of GAME_IDS) {
      const r = dealt(history, game);
      const given = r.game === "order" || r.game === "sort" ? r.answer : [];
      const limit = GAMES[game].seconds * 1000;
      expect(finish(r, given, limit + 5000)).not.toHaveProperty("error");
      expect(finish(r, given, limit + 5001)).toEqual({ error: "late" });
    }
  });
});
