import { describe, expect, it } from "vitest";
import { spreadTopics, type PlanState } from "@/lib/learning/plan";
import { planToday, testPlan, type OutlineCourse } from "@/lib/learning/today";
import type { Level } from "@/lib/learning/mastery";
import type { HomeState } from "@/lib/state";

const topics = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}` }));
const state = (levels: Record<string, Level> = {}, practicedAt: Record<string, string> = {}): PlanState => ({
  mastery: levels,
  practicedAt,
});
const ids = (days: { id: string }[][]) => days.map((d) => d.map((t) => t.id).join(" "));
const sizes = (days: unknown[][]) => days.map((d) => d.length);

describe("spreading topics over the days", () => {
  it("gives new topics two quizzes each, evenly, with the extra ones early", () => {
    expect(ids(spreadTopics(topics(4), state(), 4))).toEqual(["t1 t2", "t3 t4", "t1 t2", "t3 t4"]);
    expect(sizes(spreadTopics(topics(8), state(), 5))).toEqual([4, 3, 3, 3, 3]);
  });
  it("never asks for more than four a day", () =>
    expect(sizes(spreadTopics(topics(25), state(), 5))).toEqual([4, 4, 4, 4, 4]));
  it("starts with the weakest, then the one practiced longest ago", () => {
    const levels = { t1: "mastered", t2: "proficient", t3: "familiar", t4: "familiar" } as const;
    const at = { t1: "2026-12-01", t2: "2026-12-02", t3: "2026-12-04", t4: "2026-12-03" };
    expect(ids(spreadTopics(topics(5), state(levels, at), 2))).toEqual(["t5 t4", "t3 t5"]);
  });
  it("takes turns when every topic is Proficient or there are days to spare", () => {
    const levels = { t1: "mastered", t2: "proficient", t3: "mastered" } as const;
    const days = ids(spreadTopics(topics(3), state(levels), 7));
    expect(days[0]).toBe("t2");
    expect(new Set(days.slice(0, 3))).toEqual(new Set(["t1", "t2", "t3"]));
    for (let i = 1; i < days.length; i++) expect(days[i]).not.toBe(days[i - 1]);
  });
  it("never gives a topic twice in a day, however little time is left", () =>
    expect(ids(spreadTopics(topics(3), state(), 1))).toEqual(["t1 t2 t3"]));
  it("passing today's quizzes checks them off and brings up no others", () => {
    const levels: Record<string, Level> = {};
    const before = spreadTopics(topics(12), state(), 6)[0]!;
    expect(before).toHaveLength(4);
    for (let n = 1; n <= before.length; n++) {
      levels[before[n - 1]!.id] = "familiar";
      const now = spreadTopics(topics(12), state(levels), 6, before.slice(0, n))[0]!;
      expect(now).toEqual(before);
    }
  });
  it("keeping up never makes a later day longer, and everything ends up Proficient", () => {
    const levels: Record<string, Level> = {};
    const at: Record<string, string> = {};
    let most = Infinity;
    for (let left = 9; left > 0; left--) {
      const [now] = spreadTopics(topics(12), state(levels, at), left);
      expect(now!.length).toBeLessThanOrEqual(most);
      most = now!.length;
      for (const { id } of now!) {
        levels[id] = levels[id] ? "proficient" : "familiar";
        at[id] = `2026-12-${30 - left}`;
      }
    }
    expect(topics(12).every((t) => levels[t.id] === "proficient")).toBe(true);
  });
  it("a missed day spreads over the ones left", () => {
    expect(sizes(spreadTopics(topics(5), state(), 5))).toEqual([2, 2, 2, 2, 2]);
    expect(sizes(spreadTopics(topics(5), state(), 4))).toEqual([3, 3, 2, 2]);
  });
  it("no topics or no days: nothing", () => {
    expect(spreadTopics([], state(), 2)).toEqual([[], []]);
    expect(spreadTopics(topics(2), state(), 0)).toEqual([]);
  });
});

const DAY = "2026-12-19";
const unit = (n: number, quiz = 6) => ({
  id: `c.u${n}`,
  slug: `u${n}`,
  number: n,
  test: quiz ? 20 : 0,
  cards: new Set<string>(),
  questions: new Set<string>(),
  topics: [1, 2].map((t) => ({
    id: `c.u${n}.t${t}`,
    slug: `t${t}`,
    title: `${n}.${t} Topic`,
    quiz,
    questions: new Set<string>(),
  })),
});
const course: OutlineCourse = { id: "c", title: "Course", units: [unit(1), unit(2)] };
const student = (testDate: string | null, over: Partial<HomeState> = {}): HomeState => ({
  enrollments: [{ course: "c", testDate }],
  mastery: {},
  practicedAt: {},
  reviewed: [],
  reviewedToday: [],
  cards: [],
  mistakes: [],
  doneToday: [],
  cardReviewsToday: 0,
  units: {},
  weekXp: 0,
  weekSeconds: 0,
  streak: 0,
  dayOff: false,
  weekly: [],
  announcement: null,
  ...over,
});
const shown = (s: HomeState, c = course, last?: string) =>
  testPlan(s, c, DAY, last)?.days.map(
    (d) =>
      `${d.day.slice(5)} ${d.done ? "done " : ""}${d.test ? "test" : d.topics.map((t) => t.topic.title.slice(0, 3)).join(" ")}`,
  );

describe("the plan for a test", () => {
  it("ends with the unit test the day before", () =>
    expect(shown(student("2026-12-22"))).toEqual(["12-19 1.1 1.2", "12-20 1.1 1.2", "12-21 test"]));
  it("crosses into the new year", () =>
    expect(
      testPlan(student("2027-01-02"), course, DAY)!
        .days.map((d) => d.day)
        .slice(-2),
    ).toEqual(["2026-12-31", "2027-01-01"]));
  it("shows up from 14 days out, only for a course they're in, with a date that hasn't passed", () => {
    expect(shown(student("2027-01-02"))).toHaveLength(14);
    expect(shown(student("2027-01-03"))).toBeUndefined();
    expect(shown(student("2026-12-18"))).toBeUndefined();
    expect(shown(student(null))).toBeUndefined();
    expect(shown(student("2026-12-22", { enrollments: [] }))).toBeUndefined();
  });
  it("uses the unit they're on, and skips one with no questions", () => {
    expect(shown(student("2026-12-22"), course, "c.u2")![0]).toBe("12-19 2.1 2.2");
    const bare = { ...course, units: [unit(1, 0), unit(2)] };
    expect(shown(student("2026-12-22"), bare, "c.u1")![0]).toBe("12-19 2.1 2.2");
    expect(shown(student("2026-12-22"), { ...course, units: [unit(1, 0)] })).toBeUndefined();
  });
  it("checks off today's unit test", () => {
    const done = student("2026-12-20", { doneToday: [{ kind: "unit_test", ref: "c.u1" }] });
    expect(shown(done)).toEqual(["12-19 done test"]);
    expect(planToday(done, [course], DAY).items[0]).toMatchObject({
      label: "Take the Unit 1 test",
      done: true,
    });
  });
  it("mixed review isn't a topic quiz", () => {
    const mixed = student("2026-12-22", { doneToday: [{ kind: "topic_quiz", ref: "c" }] });
    expect(shown(mixed)).toEqual(shown(student("2026-12-22")));
  });

  it("always agrees with Today", () => {
    const levels = ["not_started", "familiar", "proficient", "mastered"] as const;
    for (let left = 0; left <= 14; left++)
      for (const a of levels)
        for (const b of levels)
          for (const quizzed of [[], ["c.u1.t1"], ["c.u1.t1", "c.u1.t2"], ["c.u2.t1"]]) {
            const date = new Date(Date.parse(DAY) + left * 86_400_000).toISOString().slice(0, 10);
            const s = student(date, {
              mastery: { "c.u1.t1": a, "c.u1.t2": b },
              doneToday: quizzed.map((ref) => ({ kind: "topic_quiz", ref })),
            });
            const first = testPlan(s, course, DAY)!.days[0]!;
            const open = first.topics.filter((t) => !t.done);
            const names = open.length ? open : first.topics;
            const item = planToday(s, [course], DAY).items.find((i) => i.key === "practice:c")!;
            expect(item.done).toBe(first.done);
            expect(item.label).toBe(
              first.test
                ? "Take the Unit 1 test"
                : names.length > 1
                  ? `Practice ${names.length} topics`
                  : `Practice ${names[0]!.topic.title}`,
            );
          }
  });
});
