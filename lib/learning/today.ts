import type { Course } from "@/lib/content/types";
import { pacificToday, topicName } from "@/lib/format";
import type { HomeState } from "@/lib/state";
import { FIX, TOPIC_QUIZ, UNIT_TEST } from "@/lib/practice/choose";
import { minutesFor } from "@/lib/practice/outcome";
import { SECONDS_PER_CARD, SITTING } from "./cards";
import { nextTest } from "./exam";
import { LEVEL_LABEL } from "./mastery";
import { spreadTopics } from "./plan";

/** The parts of a course the plan needs. `quiz` and `test` are how many questions each has. */
export type OutlineTopic = {
  id: string;
  slug: string;
  title: string;
  quiz: number;
  questions: Set<string>;
};
export type OutlineUnit = {
  id: string;
  slug: string;
  number: number;
  test: number;
  topics: OutlineTopic[];
  cards: Set<string>;
  questions: Set<string>;
};
export type OutlineCourse = { id: string; title: string; examDate?: string; units: OutlineUnit[] };

export const outlineOf = (course: Course): OutlineCourse => ({
  id: course.id,
  title: course.title,
  examDate: course.exam?.date,
  units: course.units.map((u) => ({
    id: u.id,
    slug: u.slug,
    number: u.number,
    test: Math.min(UNIT_TEST, u.questions.filter((q) => q.kind !== "frq").length),
    cards: new Set(u.cards.map((c) => c.id)),
    questions: new Set(u.questions.map((q) => q.id)),
    topics: u.topics.map((t) => ({
      id: t.id,
      slug: t.slug,
      title: topicName(t),
      quiz: Math.min(TOPIC_QUIZ, u.questions.filter((q) => q.topicId === t.id).length),
      questions: new Set(u.questions.filter((q) => q.topicId === t.id).map((q) => q.id)),
    })),
  })),
});

export type TodayItem = {
  key: string;
  label: string;
  detail?: string;
  minutes: number;
  href: string;
  done: boolean;
  /** The topics it covers, so What to study next can list others. */
  topics?: string[];
};
/** `minutes` is what's left to do. */
export type TodayPlan = { items: TodayItem[]; minutes: number };

const MAX_ITEMS = 4;
const MAX_MINUTES = 25;
const MIN_MISTAKES = 3;
const LEARN_MINUTES = 10;
const TEST_WINDOW_DAYS = 14;

const cardMinutes = (count: number) => Math.max(1, Math.round((count * SECONDS_PER_CARD) / 60));
const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
const countdown = (name: string, days: number) =>
  `${name} ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}.`;

/**
 * The unit a student is on in a course: the one they opened last anywhere, if it's in this course, then the one they
 * last studied here, then the first. Today, Continue, and My courses all use this, so they name the same unit.
 */
export const currentUnit = <U extends { id: string }>(
  course: { id: string; units: U[] },
  state: Pick<HomeState, "units">,
  lastUnit?: string | null,
): U | undefined =>
  course.units.find((u) => u.id === lastUnit) ??
  course.units.find((u) => u.id === state.units[course.id]) ??
  course.units[0];

/** Close enough to a test to plan for it. */
export const planWindow = (today: string, test: string) => daysBetween(today, test) <= TEST_WINDOW_DAYS;

/** `test` days are for the unit test instead of topics. */
export type PlanDay = {
  day: string;
  test: boolean;
  topics: { unit: OutlineUnit; topic: OutlineTopic; done: boolean }[];
  done: boolean;
};
export type TestPlan = {
  unit: OutlineUnit;
  date: string;
  isExam: boolean;
  daysLeft: number;
  days: PlanDay[];
};

/**
 * Every day until the next test, when it's two weeks away or less: topics from the unit they're on, then the unit test
 * the day before. Today's list and the course page both read it, so they always say the same thing. On the day of the
 * test it's one topic.
 */
export function testPlan(
  state: HomeState,
  course: OutlineCourse,
  today: string,
  lastUnit?: string | null,
): TestPlan | null {
  const enrollment = state.enrollments.find((e) => e.course === course.id);
  const next = enrollment && nextTest(today, enrollment.testDate, course.examDate);
  if (!next || !planWindow(today, next.date)) return null;
  const daysLeft = daysBetween(today, next.date);
  const units = course.units.filter((u) => u.topics.some((t) => t.quiz > 0));
  const unit = currentUnit({ ...course, units }, state, lastUnit);
  if (!unit) return null;

  const finished = new Set(state.doneToday.map((d) => `${d.kind}:${d.ref}`));
  const isDone = (t: OutlineTopic) => finished.has(`topic_quiz:${t.id}`);
  const unitOf = new Map(course.units.flatMap((u) => u.topics.map((t) => [t.id, u])));
  const testDay = daysLeft > 0 && unit.test > 0;
  const topics = unit.topics.filter((t) => t.quiz > 0);
  // A quiz on any topic in the course counts for today.
  const quizzed = course.units.flatMap((u) => u.topics.filter(isDone));
  const lists =
    daysLeft > 0
      ? spreadTopics(topics, state, testDay ? daysLeft - 1 : daysLeft, quizzed)
      : [quizzed.length ? quizzed : spreadTopics(topics, state, 1)[0]!.slice(0, 1)];
  const days = lists.map((topics, i): PlanDay => {
    const list = topics.map((topic) => ({
      unit: unitOf.get(topic.id)!,
      topic,
      done: i === 0 && isDone(topic),
    }));
    return { day: addDays(today, i), test: false, topics: list, done: list.every((t) => t.done) };
  });
  if (testDay) {
    const day = addDays(today, daysLeft - 1);
    days.push({ day, test: true, topics: [], done: day === today && finished.has(`unit_test:${unit.id}`) });
  }
  return { unit, date: next.date, isExam: next.isExam, daysLeft, days };
}

/**
 * Finished items always stay. Unfinished ones fill the room that's left, in order. Practice for a test is never left out
 * for time, because the course page has the same plan.
 */
function choose(items: TodayItem[], planned: Set<TodayItem>): TodayItem[] {
  const kept = new Set(items.filter((i) => i.done).slice(0, MAX_ITEMS));
  let total = [...kept].reduce((sum, i) => sum + i.minutes, 0);
  for (const item of items) {
    if (item.done) continue;
    if (kept.size >= MAX_ITEMS) break;
    if (!planned.has(item) && kept.size > 0 && total + item.minutes > MAX_MINUTES) continue;
    kept.add(item);
    total += item.minutes;
  }
  return items.filter((i) => kept.has(i));
}

/**
 * What to study today, in order: at most 4 things, and about 25 minutes on top of practice for a test. Nothing is stored: finished items are
 * worked out from what the student did today, so they stay on the list with a check.
 * `today` is a date in California. `lastUnit` is the unit they opened most recently in any course.
 */
export function planToday(
  state: HomeState,
  outline: OutlineCourse[],
  today: string,
  lastUnit?: string | null,
): TodayPlan {
  const enrolled = state.enrollments.flatMap((e) => {
    const course = outline.find((c) => c.id === e.course);
    return course ? [{ course, testDate: e.testDate }] : [];
  });
  const levelOf = (topic: OutlineTopic) => state.mastery[topic.id] ?? "not_started";
  const items: TodayItem[] = [];

  // 1. Flashcards due in their courses.
  const deck = new Set(enrolled.flatMap(({ course }) => course.units.flatMap((u) => [...u.cards])));
  const cards = state.cards.filter((c) => deck.has(c.id));
  const goal = Math.min(SITTING, cards.length + state.cardReviewsToday);
  if (goal > 0) {
    const left = Math.min(cards.length, Math.max(0, goal - state.cardReviewsToday));
    const shown = left || goal;
    items.push({
      key: "cards",
      label: `Review ${shown} flashcard${shown === 1 ? "" : "s"}`,
      minutes: cardMinutes(shown),
      href: "/review?start=cards",
      done: left === 0,
    });
  }

  // 2. The mistakes bank, up to what Review deals in one go.
  const bank = new Set(outline.flatMap((c) => c.units.flatMap((u) => [...u.questions])));
  const missed = state.mistakes.filter((m) => bank.has(m.id)).length;
  const fixed = state.doneToday.some((d) => d.kind === "mistakes");
  if (fixed || missed >= MIN_MISTAKES) {
    const count = Math.min(FIX, Math.max(MIN_MISTAKES, missed));
    items.push({
      key: "mistakes",
      label: fixed ? "Fix questions from your mistakes" : `Fix ${count} questions from your mistakes`,
      minutes: minutesFor("mistakes", count),
      href: "/review?start=mistakes",
      done: fixed,
    });
  }

  // 3. Today's part of the plan for each test or AP exam coming up, soonest first.
  const tests = enrolled
    .flatMap(({ course }) => {
      const plan = testPlan(state, course, today, lastUnit);
      return plan ? [{ course, ...plan }] : [];
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const planned = new Set<TodayItem>();
  for (const { course, unit, isExam, daysLeft, days } of tests) {
    const { test, topics, done } = days[0]!;
    const when = countdown(isExam ? "AP exam" : "Test", daysLeft);
    const base = `/c/${course.id}`;
    const left = topics.filter((t) => !t.done);
    const shown = left.length ? left : topics;
    const minutes = shown.reduce((sum, t) => sum + minutesFor("topic_quiz", t.topic.quiz), 0);
    const key = `practice:${course.id}`;
    let item: TodayItem;
    if (test)
      item = {
        key,
        label: `Take the Unit ${unit.number} test`,
        detail: when,
        minutes: minutesFor("unit_test", unit.test),
        href: `${base}/${unit.slug}/practice?start=test`,
        done,
      };
    else if (shown.length > 1)
      item = {
        key,
        label: `Practice ${shown.length} topics`,
        detail: when,
        minutes,
        href: `${base}#plan`,
        done,
      };
    else {
      const { topic, unit: home } = shown[0]!;
      const level = levelOf(topic);
      item = {
        key,
        label: `Practice ${topic.title}`,
        detail: `${level === "not_started" ? "Not started yet." : `You're at ${LEVEL_LABEL[level]}.`} ${when}`,
        minutes,
        href: `${base}/${home.slug}/practice?topic=${topic.slug}`,
        done,
      };
    }
    item.topics = topics.map((t) => t.topic.id);
    planned.add(item);
    items.push(item);
  }

  // 4. Something new, only if nothing above. Once it's finished it stays, whatever today's studying adds above it.
  // Cards due before today and tests can't have come from today's studying. Other lines might have.
  const busyAlready = tests.length > 0 || cards.some((c) => pacificToday(new Date(c.due)) < today);
  const changedToday = (t: OutlineTopic) =>
    !!state.practicedAt[t.id] && pacificToday(new Date(state.practicedAt[t.id]!)) === today;
  const learned = enrolled.flatMap(({ course }) =>
    course.units.flatMap((unit) =>
      unit.topics
        .filter(
          (t) => state.reviewedToday.includes(t.id) && (levelOf(t) === "not_started" || changedToday(t)),
        )
        .map((topic) => ({ course, unit, topic })),
    ),
  );
  const recent = (enrolled.find((e) => e.course.units.some((u) => u.id === lastUnit)) ?? enrolled[0])?.course;
  const unit = recent && currentUnit(recent, state, lastUnit);
  const next = unit?.topics.find((t) => levelOf(t) === "not_started" && !state.reviewed.includes(t.id));
  const learn = learned[0] ?? (recent && unit && next && { course: recent, unit, topic: next });
  if (learn && (learned.length > 0 ? !busyAlready : items.length === 0)) {
    const several = learned.length > 1;
    const base = `/c/${learn.course.id}/${learn.unit.slug}/learn`;
    items.push({
      key: "learn",
      label: several ? `Learn ${learned.length} topics` : `Learn ${learn.topic.title}`,
      detail: learn.course.title,
      minutes: LEARN_MINUTES,
      href: several ? base : `${base}/${learn.topic.slug}`,
      done: learned.length > 0,
      topics: (several ? learned.map((l) => l.topic) : [learn.topic]).map((t) => t.id),
    });
  }

  const chosen = choose(items, planned);
  return { items: chosen, minutes: chosen.reduce((sum, i) => sum + (i.done ? 0 : i.minutes), 0) };
}

/** Before 5 am still counts as the evening. */
export function greeting(now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "America/Los_Angeles",
    }).format(now),
  );
  return hour < 5 || hour >= 17 ? "Good evening" : hour < 12 ? "Good morning" : "Good afternoon";
}
