import { describe, expect, it } from "vitest";
import { studyNext } from "@/lib/learning/next";
import { ultraOpen, type MasteryMap } from "@/lib/learning/mastery";
import type { OutlineCourse } from "@/lib/learning/today";
import { mondayOf } from "@/lib/format";
import type { HomeState } from "@/lib/state";

const course: OutlineCourse = {
  id: "c",
  title: "Course",
  units: [1, 2].map((n) => ({
    id: `c.u${n}`,
    slug: `u${n}`,
    number: n,
    test: 20,
    cards: new Set<string>(),
    questions: new Set<string>(),
    topics: [1, 2, 3, 4].map((t) => ({
      id: `c.u${n}.t${t}`,
      slug: `t${t}`,
      title: `${n}.${t} Topic`,
      quiz: 6,
      questions: new Set([`c.u${n}.t${t}.a`, `c.u${n}.t${t}.b`]),
    })),
  })),
};
const state = (over: Partial<HomeState>): HomeState => ({
  ...{ enrollments: [{ course: "c", testDate: null }], mastery: {}, practicedAt: {}, reviewed: [] },
  ...{ reviewedToday: [], cards: [], mistakes: [], doneToday: [], cardReviewsToday: 0, units: {} },
  ...{ weekXp: 0, weekSeconds: 0, streak: 0, dayOff: false, weekly: [], announcement: null },
  ...over,
});
const miss = (id: string) => ({ id, course: "c", unit: "c.u1" });
const next = (over: Partial<HomeState>, skip: string[] = [], lastUnit?: string) =>
  studyNext(state(over), [course], new Set(skip), lastUnit).map((t) => `${t.label}, ${t.detail}`);

describe("what to study next", () => {
  it("is the next new topics when nothing is weak yet", () =>
    expect(next({})).toEqual(["1.1 Topic, New", "1.2 Topic, New", "1.3 Topic, New"]));
  it("leaves out what Today already lists", () =>
    expect(next({}, ["c.u1.t1"])).toEqual(["1.2 Topic, New", "1.3 Topic, New", "1.4 Topic, New"]));
  it("puts Learning first, the most mistakes first, then the longest ago", () =>
    expect(
      next({
        mastery: {
          "c.u1.t1": "proficient",
          "c.u1.t2": "familiar",
          "c.u1.t3": "familiar",
          "c.u2.t1": "familiar",
          "c.u2.t2": "mastered",
        },
        practicedAt: { "c.u1.t2": "2026-12-10", "c.u1.t3": "2026-12-01", "c.u2.t1": "2026-12-12" },
        mistakes: ["c.u2.t1.a", "c.u2.t1.b", "c.u1.t1.a"].map(miss),
      }),
    ).toEqual(["2.1 Topic, Learning, 2 mistakes to fix", "1.3 Topic, Learning", "1.2 Topic, Learning"]));
  it("brings up a Proficient topic only for its mistakes", () =>
    expect(
      next({
        mastery: { "c.u1.t1": "proficient", "c.u1.t2": "proficient" },
        mistakes: [miss("c.u1.t2.a")],
      })[0],
    ).toBe("1.2 Topic, Proficient, 1 mistake to fix"));
  it("takes new topics from the unit they're on", () =>
    expect(next({}, [], "c.u2")[0]).toBe("2.1 Topic, New"));
  it("has nothing without a course", () => expect(next({ enrollments: [] })).toEqual([]));
});

describe("ultra hard mode", () => {
  const unit = {
    topics: [{ id: "a" }, { id: "b" }, { id: "empty" }],
    questions: [{ topicId: "a" }, { topicId: "b" }],
  };
  const open = (mastery: MasteryMap) => ultraOpen(unit, mastery);
  it("opens when every topic with questions is Mastered", () => {
    expect(open({ a: "mastered", b: "mastered" })).toBe(true);
    expect(open({ a: "mastered", b: "proficient" })).toBe(false);
    expect(open({})).toBe(false);
    expect(ultraOpen({ topics: [], questions: [] }, {})).toBe(false);
  });
});

it("finds the Monday of any day's week", () => {
  expect(mondayOf("2026-12-14")).toBe("2026-12-14");
  expect(mondayOf("2026-12-19")).toBe("2026-12-14");
  expect(mondayOf("2026-12-20")).toBe("2026-12-14");
  expect(mondayOf("2027-01-01")).toBe("2026-12-28");
});
