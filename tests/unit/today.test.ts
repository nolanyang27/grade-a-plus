import { describe, expect, it } from "vitest";
import { currentUnit, greeting, planToday, type OutlineCourse } from "@/lib/learning/today";
import type { HomeState } from "@/lib/state";

const DAY = "2026-12-19";

const course = (id: string, title: string): OutlineCourse => ({
  id,
  title,
  units: ["u1", "u2"].map((slug, i) => ({
    id: `${id}.${slug}`,
    slug,
    number: i + 1,
    test: 20,
    cards: new Set(Array.from({ length: 60 }, (_, n) => `${id}.${slug}.card.${n}`)),
    questions: new Set(Array.from({ length: 20 }, (_, n) => `${id}.${slug}.q${n}`)),
    topics: [1, 2, 3].map((n) => ({
      id: `${id}.${slug}.t${n}`,
      slug: `t${n}`,
      title: `${i + 1}.${n} Topic`,
      quiz: 6,
      questions: new Set([`${id}.${slug}.q${n}`]),
    })),
  })),
});
const history = course("history", "History");
const bio = course("bio", "Biology");
const outline = [history, bio];

const empty: HomeState = {
  enrollments: [],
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
};
const student = (over: Partial<HomeState>): HomeState => ({
  ...empty,
  enrollments: [{ course: "history", testDate: null }],
  ...over,
});
const NOW = "2026-12-19T20:00:00Z";
const cards = (n: number, due = "2026-12-18T20:00:00Z", from = "history", unit = "u1") =>
  Array.from({ length: n }, (_, i) => ({
    id: `${from}.${unit}.card.${i}`,
    course: from,
    unit: `${from}.${unit}`,
    due,
  }));
const mistakes = (n: number, from = "history") =>
  Array.from({ length: n }, (_, i) => ({ id: `${from}.u1.q${i}`, course: from, unit: `${from}.u1` }));
const started = (id: string, unit = "u1") => ({
  [`${id}.${unit}.t1`]: "proficient" as const,
  [`${id}.${unit}.t2`]: "proficient" as const,
  [`${id}.${unit}.t3`]: "familiar" as const,
});
const labels = (state: HomeState, last?: string) =>
  planToday(state, outline, DAY, last).items.map((i) => `${i.done ? "done: " : ""}${i.label}`);

describe("scripted students", () => {
  it("brand new: learn the first topic", () => {
    expect(planToday(student({}), outline, DAY)).toEqual({
      minutes: 10,
      items: [
        {
          key: "learn",
          label: "Learn 1.1 Topic",
          detail: "History",
          minutes: 10,
          href: "/c/history/u1/learn/t1",
          done: false,
          topics: ["history.u1.t1"],
        },
      ],
    });
  });

  it("flashcards and mistakes due: both, in that order, with times", () => {
    const plan = planToday(student({ cards: cards(14), mistakes: mistakes(3) }), outline, DAY);
    expect(plan.items).toMatchObject([
      { label: "Review 14 flashcards", minutes: 6, href: "/review?start=cards", done: false },
      {
        label: "Fix 3 questions from your mistakes",
        minutes: 5,
        href: "/review?start=mistakes",
        done: false,
      },
    ]);
    expect(plan.minutes).toBe(11);
  });

  it("a test in 5 days: the weakest topic in the unit they're on", () => {
    const state = student({
      enrollments: [{ course: "history", testDate: "2026-12-24" }],
      mastery: started("history", "u2"),
      units: { history: "history.u2" },
    });
    expect(planToday(state, outline, DAY).items).toMatchObject([
      {
        label: "Practice 2.3 Topic",
        detail: "You're at Learning. Test in 5 days.",
        minutes: 8,
        href: "/c/history/u2/practice?topic=t3",
        done: false,
      },
    ]);
  });

  it("everything caught up: nothing to do", () => {
    const state = student({ mastery: started("history"), units: { history: "history.u1" } });
    expect(planToday(state, outline, DAY)).toEqual({ items: [], minutes: 0 });
  });

  it("finished items stay on the list, checked off", () => {
    const before = student({
      enrollments: [{ course: "history", testDate: "2026-12-21" }],
      cards: cards(10),
      mastery: started("history"),
      units: { history: "history.u1" },
    });
    expect(labels(before)).toEqual(["Review 10 flashcards", "Practice 1.3 Topic"]);
    const halfway = { ...before, cards: cards(4), cardReviewsToday: 6 };
    expect(labels(halfway)).toEqual(["Review 4 flashcards", "Practice 1.3 Topic"]);
    const cardsDone = { ...before, cards: [], cardReviewsToday: 10 };
    expect(labels(cardsDone)).toEqual(["done: Review 10 flashcards", "Practice 1.3 Topic"]);
    const allDone = {
      ...cardsDone,
      mastery: { ...before.mastery, "history.u1.t3": "proficient" as const },
      doneToday: [{ kind: "topic_quiz", ref: "history.u1.t3" }],
    };
    expect(labels(allDone)).toEqual(["done: Review 10 flashcards", "done: Practice 1.3 Topic"]);
    expect(planToday(allDone, outline, DAY).minutes).toBe(0);
  });

  it("a mistakes session checks off the mistakes line, even when some are left", () => {
    const state = student({ mistakes: mistakes(4), doneToday: [{ kind: "mistakes", ref: "all" }] });
    expect(labels(state)).toEqual(["done: Fix questions from your mistakes"]);
  });

  it("reading a topic checks Learn off, and it stays through whatever comes next", () => {
    const read = student({ reviewed: ["history.u1.t1"], reviewedToday: ["history.u1.t1"] });
    const done = "done: Learn 1.1 Topic";
    expect(labels(read)).toEqual([done]);
    const quizzed = {
      mastery: { "history.u1.t1": "familiar" as const },
      practicedAt: { "history.u1.t1": NOW },
      doneToday: [{ kind: "topic_quiz", ref: "history.u1.t1" }],
    };
    expect(labels({ ...read, ...quizzed })).toEqual([done]);
    expect(labels(read, "history.u2")).toEqual([done]);
    expect(labels({ ...read, cardReviewsToday: 10 })).toEqual(["done: Review 10 flashcards", done]);
    // New cards rated Again come due the same day, and a quiz adds mistakes. Both lines are newer than Learn.
    const later = { ...read, ...quizzed, cards: cards(20, NOW), cardReviewsToday: 10, mistakes: mistakes(8) };
    expect(labels(later)).toContain(done);
    const two = ["history.u1.t1", "history.u1.t2"];
    expect(labels({ ...read, reviewed: two, reviewedToday: two })).toEqual(["done: Learn 2 topics"]);
  });

  it("a quiz alone never counts as learning the topic", () => {
    const quizzed = student({
      mastery: { "history.u1.t1": "familiar" },
      practicedAt: { "history.u1.t1": NOW },
      doneToday: [{ kind: "topic_quiz", ref: "history.u1.t1" }],
    });
    expect(labels(quizzed)).toEqual(["Learn 1.2 Topic"]);
  });

  it("Learn stays off the list when there was already something to do", () => {
    const read = { reviewed: ["history.u1.t1"], reviewedToday: ["history.u1.t1"] };
    expect(labels(student({ ...read, cards: cards(5) }))).toEqual(["Review 5 flashcards"]);
    const test = student({ ...read, enrollments: [{ course: "history", testDate: "2026-12-30" }] });
    expect(labels(test)).toEqual(["Practice 1.1 Topic"]);
  });

  it("rereading a topic from before today doesn't check off the new one", () => {
    const state = student({
      mastery: { "history.u1.t1": "familiar" },
      practicedAt: { "history.u1.t1": "2026-12-10T20:00:00Z" },
      reviewed: ["history.u1.t1"],
      reviewedToday: ["history.u1.t1"],
    });
    expect(labels(state)).toEqual(["Learn 1.2 Topic"]);
  });

  it("finished practice survives a second quiz, a new unit, and a pile of new cards", () => {
    const state = student({
      enrollments: [{ course: "history", testDate: "2026-12-30" }],
      doneToday: [{ kind: "topic_quiz", ref: "history.u1.t3" }],
    });
    expect(labels(state)).toEqual(["done: Practice 1.3 Topic"]);
    expect(labels(state, "history.u2")).toEqual(["done: Practice 1.3 Topic"]);
    const busy = { ...state, cards: cards(40), mistakes: mistakes(9) };
    expect(labels(busy)).toContain("done: Practice 1.3 Topic");
    const twice = [...state.doneToday, { kind: "topic_quiz", ref: "history.u1.t1" }];
    expect(labels({ ...state, doneToday: twice })).toEqual(["done: Practice 2 topics"]);
  });
});

describe("limits", () => {
  it("caps flashcards at 30 a day, and mistakes at what Review deals", () => {
    const state = student({ cards: cards(50), mistakes: mistakes(12) });
    expect(labels(state)).toEqual(["Review 30 flashcards", "Fix 5 questions from your mistakes"]);
    expect(planToday(state, outline, DAY).minutes).toBe(21);
    expect(labels({ ...state, cards: cards(40), cardReviewsToday: 10 })[0]).toBe("Review 20 flashcards");
    expect(labels({ ...state, cards: cards(20), cardReviewsToday: 30 })[0]).toBe(
      "done: Review 30 flashcards",
    );
  });
  it("leaves out mistakes under 3", () => {
    expect(labels(student({ cards: cards(1), mistakes: mistakes(2) }))).toEqual(["Review 1 flashcard"]);
  });
  it("stops at about 25 minutes, but never leaves out practice for a test", () => {
    const state = student({ cards: cards(30), mistakes: mistakes(8) });
    const test = [{ course: "history", testDate: "2026-12-20" }];
    const review = ["Review 30 flashcards", "Fix 5 questions from your mistakes"];
    expect(labels(state)).toEqual(review);
    expect(labels({ ...state, enrollments: test })).toEqual([...review, "Take the Unit 1 test"]);
  });
  it("never lists more than 4", () => {
    const many = ["a", "b", "c", "d", "e"].map((id) => course(id, id));
    const state = student({
      enrollments: many.map((c) => ({ course: c.id, testDate: "2026-12-20" })),
      cards: cards(2, undefined, "a"),
      doneToday: many.map((c) => ({ kind: "topic_quiz", ref: `${c.id}.u1.t1` })),
    });
    expect(planToday(state, many, DAY).items.length).toBeLessThanOrEqual(4);
  });
});

describe("test dates", () => {
  const on = (testDate: string) =>
    student({ enrollments: [{ course: "history", testDate }], mastery: started("history") });
  it("a date in the past is ignored", () => expect(labels(on("2026-12-18"))).toEqual([]));
  it("today counts", () =>
    expect(planToday(on(DAY), outline, DAY).items[0]!.detail).toBe("You're at Learning. Test today."));
  it("tomorrow reads naturally", () =>
    expect(planToday(on("2026-12-20"), outline, DAY).items[0]).toMatchObject({
      label: "Take the Unit 1 test",
      detail: "Test tomorrow.",
      href: "/c/history/u1/practice?start=test",
    }));
  it("14 days counts, 15 doesn't", () => {
    expect(labels(on("2027-01-02"))).toHaveLength(1);
    expect(labels(on("2027-01-03"))).toHaveLength(0);
  });
  it("the soonest test comes first", () => {
    const state = student({
      enrollments: [
        { course: "history", testDate: "2026-12-30" },
        { course: "bio", testDate: "2026-12-29" },
      ],
    });
    expect(planToday(state, outline, DAY).items.map((i) => i.href)).toEqual([
      "/c/bio/u1/practice?topic=t1",
      "/c/history/u1/practice?topic=t1",
    ]);
  });
  it("ties on level go to the topic practiced longest ago", () => {
    const state = student({
      enrollments: [{ course: "history", testDate: "2026-12-23" }],
      mastery: { "history.u1.t1": "familiar", "history.u1.t2": "familiar", "history.u1.t3": "familiar" },
      practicedAt: {
        "history.u1.t1": "2026-12-18T00:00:00Z",
        "history.u1.t2": "2026-12-10T00:00:00Z",
        "history.u1.t3": "2026-12-12T00:00:00Z",
      },
    });
    expect(labels(state)).toEqual(["Practice 1.2 Topic"]);
  });
  it("skips topics that have no quiz questions", () => {
    const bare = course("history", "History");
    bare.units[0]!.topics[0]!.quiz = 0;
    const state = student({ enrollments: [{ course: "history", testDate: "2026-12-30" }] });
    expect(planToday(state, [bare], DAY).items[0]!.label).toBe("Practice 1.2 Topic");
  });
});

describe("missing content", () => {
  it("no courses: an empty plan", () =>
    expect(planToday(empty, outline, DAY)).toEqual({ items: [], minutes: 0 }));
  it("an enrolled course that was removed is ignored everywhere", () => {
    const state = student({
      enrollments: [{ course: "gone", testDate: "2026-12-20" }],
      cards: cards(5, undefined, "gone"),
      mistakes: mistakes(5, "gone"),
      units: { gone: "gone.u1" },
      reviewedToday: ["gone.u1.t1"],
      doneToday: [{ kind: "topic_quiz", ref: "gone.u1.t1" }],
    });
    expect(planToday(state, outline, DAY, "gone.u1")).toEqual({ items: [], minutes: 0 });
  });
  it("a removed card, question, or unit is ignored", () => {
    const state = student({
      cards: [
        { id: "history.u1.card.gone", course: "history", unit: "history.u1", due: "2026-12-18T20:00:00Z" },
      ],
      mistakes: mistakes(3).map((m) => ({ ...m, id: `${m.id}-gone` })),
      units: { history: "history.u9" },
    });
    expect(labels(state)).toEqual(["Learn 1.1 Topic"]);
  });
  it("cards from a course they left don't count", () =>
    expect(labels(student({ cards: cards(5, undefined, "bio") }))).toEqual(["Learn 1.1 Topic"]));
});

it("Learn follows the unit they used last, across courses", () => {
  const state = student({
    enrollments: [
      { course: "history", testDate: null },
      { course: "bio", testDate: null },
    ],
    units: { history: "history.u1", bio: "bio.u2" },
  });
  expect(planToday(state, outline, DAY, "bio.u2").items[0]!.href).toBe("/c/bio/u2/learn/t1");
  // Practice follows it too, so Today and Continue never name two units of one course.
  const test = { ...state, enrollments: [{ course: "history", testDate: "2026-12-30" }] };
  expect(planToday(test, outline, DAY, "history.u2").items[0]!.href).toBe("/c/history/u2/practice?topic=t1");
  expect(currentUnit(history, state, "history.u2")!.id).toBe("history.u2");
  expect(currentUnit(history, state, "bio.u2")!.id).toBe("history.u1");
  expect(currentUnit(history, empty)!.id).toBe("history.u1");
});

it("greets by the time in California, not the server's", () => {
  expect(greeting(new Date("2026-12-19T16:00:00Z"))).toBe("Good morning");
  expect(greeting(new Date("2026-12-19T20:00:00Z"))).toBe("Good afternoon");
  expect(greeting(new Date("2026-12-20T04:00:00Z"))).toBe("Good evening");
  expect(greeting(new Date("2026-12-19T09:00:00Z"))).toBe("Good evening");
  expect(greeting(new Date("2026-07-01T18:59:00Z"))).toBe("Good morning");
});

describe("AP exam dates", () => {
  const withExam = outline.map((c) => (c.id === "history" ? { ...c, examDate: "2027-05-07" } : c));
  const plan = (day: string, over: Partial<HomeState> = {}) =>
    planToday(student({ mastery: started("history"), ...over }), withExam, day).items;
  const set = (testDate: string) => ({ enrollments: [{ course: "history", testDate }] });

  it("plans practice in the last two weeks, with nothing typed in", () => {
    expect(plan("2027-04-22").some((i) => i.key === "practice:history")).toBe(false);
    expect(plan("2027-04-23")[0]).toMatchObject({
      key: "practice:history",
      label: "Practice 1.3 Topic",
      detail: "You're at Learning. AP exam in 14 days.",
    });
    expect(plan("2027-05-06")[0]!.detail).toContain("AP exam tomorrow.");
    expect(plan("2027-05-07")[0]!.detail).toContain("AP exam today.");
  });

  it("drops the exam the day after", () => {
    expect(plan("2027-05-08").some((i) => i.key === "practice:history")).toBe(false);
  });

  it("counts down to the student's own date or the exam, whichever comes first", () => {
    expect(plan("2027-05-01", set("2027-05-04"))[0]!.detail).toContain("Test in 3 days.");
    expect(plan("2027-05-01", set("2027-05-10"))[0]!.detail).toContain("AP exam in 6 days.");
    expect(plan("2027-05-01", set("2027-06-01"))[0]!.detail).toContain("AP exam in 6 days.");
    expect(plan("2027-05-08", set("2027-05-10"))[0]!.detail).toContain("Test in 2 days.");
  });

  it("goes back to the exam once the student's date has passed", () => {
    expect(plan("2027-05-05", set("2027-05-04"))[0]!.detail).toContain("AP exam in 2 days.");
  });

  it("gives a course one line, not one for each date", () => {
    const items = plan("2027-05-01", set("2027-05-04"));
    expect(items.filter((i) => i.key === "practice:history")).toHaveLength(1);
  });

  it("puts exams and tests in date order across courses", () => {
    const both = {
      mastery: { ...started("history"), ...started("bio") },
      enrollments: [
        { course: "history", testDate: null },
        { course: "bio", testDate: "2027-05-03" },
      ],
    };
    expect(plan("2027-05-01", both).map((i) => i.key)).toEqual(["practice:bio", "practice:history"]);
  });
});
