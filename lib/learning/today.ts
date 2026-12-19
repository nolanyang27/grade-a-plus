import type { Course } from "@/lib/content/types";
import type { HomeState } from "@/lib/state";
import { LEVEL_LABEL, rank } from "./mastery";

/** The parts of a course the plan needs. */
export type OutlineTopic = { id: string; slug: string; title: string; quiz: boolean };
export type OutlineUnit = {
  id: string;
  slug: string;
  topics: OutlineTopic[];
  cards: Set<string>;
  questions: Set<string>;
};
export type OutlineCourse = { id: string; title: string; units: OutlineUnit[] };

/** Free-response questions are self-scored on their own page, so they don't make a topic quiz. */
export const outlineOf = (course: Course): OutlineCourse => ({
  id: course.id,
  title: course.title,
  units: course.units.map((u) => {
    const quiz = new Set(u.questions.flatMap((q) => (q.kind === "frq" ? [] : [q.topicId])));
    return {
      id: u.id,
      slug: u.slug,
      cards: new Set(u.cards.map((c) => c.id)),
      questions: new Set(u.questions.map((q) => q.id)),
      topics: u.topics.map((t) => ({
        id: t.id,
        slug: t.slug,
        title: `${t.number} ${t.title}`,
        quiz: quiz.has(t.id),
      })),
    };
  }),
});

export type TodayItem = {
  key: string;
  label: string;
  detail?: string;
  minutes: number;
  href: string;
  done: boolean;
};
/** `minutes` is what's left to do. */
export type TodayPlan = { items: TodayItem[]; minutes: number };

const MAX_ITEMS = 4;
const MAX_MINUTES = 25;
const CARDS = { cap: 30, minutes: 25 / 60 };
const MISTAKES = { min: 3, cap: 8, minutes: 1.5 };
const QUIZ_MINUTES = 6 * MISTAKES.minutes;
const LEARN_MINUTES = 10;
const TEST_WINDOW_DAYS = 14;

const minutesFor = (count: number, each: number) => Math.max(1, Math.round(count * each));
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const countdown = (days: number) =>
  days === 0 ? "Test today." : days === 1 ? "Test tomorrow." : `Test in ${days} days.`;

/** The unit a student used last in a course. The first one if they haven't started, or if that unit is gone. */
export const currentUnit = <U extends { id: string }>(
  course: { id: string; units: U[] },
  state: Pick<HomeState, "units">,
): U | undefined => course.units.find((u) => u.id === state.units[course.id]) ?? course.units[0];

/**
 * What to study today, in order, at most 4 things and about 25 minutes. Nothing is stored: finished items are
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
  const quizzed = new Set(state.doneToday.flatMap((d) => (d.kind === "topic_quiz" ? [d.ref] : [])));
  const items: TodayItem[] = [];
  let total = 0;
  let full = false;
  const add = (item: TodayItem) => {
    full ||= items.length >= MAX_ITEMS || (items.length > 0 && total + item.minutes > MAX_MINUTES);
    if (full) return;
    items.push(item);
    total += item.minutes;
  };

  // 1. Flashcards due in their courses.
  const deck = new Set(enrolled.flatMap(({ course }) => course.units.flatMap((u) => [...u.cards])));
  const due = state.cards.filter((c) => deck.has(c.id)).length;
  const goal = Math.min(CARDS.cap, due + state.cardReviewsToday);
  if (goal > 0) {
    const left = Math.min(due, Math.max(0, goal - state.cardReviewsToday));
    const shown = left || goal;
    add({
      key: "cards",
      label: `Review ${shown} flashcard${shown === 1 ? "" : "s"}`,
      minutes: minutesFor(shown, CARDS.minutes),
      href: "/review?start=cards",
      done: left === 0,
    });
  }

  // 2. The mistakes bank.
  const bank = new Set(outline.flatMap((c) => c.units.flatMap((u) => [...u.questions])));
  const missed = state.mistakes.filter((m) => bank.has(m.id)).length;
  const fixed = state.doneToday.some((d) => d.kind === "mistakes");
  if (fixed || missed >= MISTAKES.min) {
    const count = Math.min(MISTAKES.cap, Math.max(MISTAKES.min, missed));
    add({
      key: "mistakes",
      label: fixed ? "Fix questions from your mistakes" : `Fix ${count} questions from your mistakes`,
      minutes: minutesFor(count, MISTAKES.minutes),
      href: "/review?start=mistakes",
      done: fixed,
    });
  }

  // 3. The weakest topic for each test coming up, soonest first.
  const tests = enrolled
    .flatMap(({ course, testDate }) => {
      const days = testDate ? daysBetween(today, testDate) : -1;
      return days >= 0 && days <= TEST_WINDOW_DAYS ? [{ course, days }] : [];
    })
    .sort((a, b) => a.days - b.days);
  const levelOf = (topic: OutlineTopic) => state.mastery[topic.id] ?? "not_started";
  for (const { course, days } of tests) {
    const current = currentUnit(course, state);
    // A quiz finished today in this course checks the line off, even if they've moved to another unit since.
    const finished = [current, ...course.units].flatMap((u) =>
      (u?.topics ?? []).filter((t) => quizzed.has(t.id)).map((topic) => ({ unit: u!, topic })),
    )[0];
    const weakest = (current?.topics ?? [])
      .filter((t) => t.quiz)
      .sort(
        (a, b) =>
          rank(levelOf(a)) - rank(levelOf(b)) ||
          (state.practicedAt[a.id] ?? "").localeCompare(state.practicedAt[b.id] ?? ""),
      )[0];
    const pick = finished ?? (current && weakest && { unit: current, topic: weakest });
    if (!pick) continue;
    const level = levelOf(pick.topic);
    add({
      key: `practice:${pick.topic.id}`,
      label: `Practice ${pick.topic.title}`,
      detail: `${level === "not_started" ? "Not started yet." : `You're at ${LEVEL_LABEL[level]}.`} ${countdown(days)}`,
      minutes: QUIZ_MINUTES,
      href: `/c/${course.id}/${pick.unit.slug}/practice?topic=${pick.topic.slug}`,
      done: !!finished,
    });
  }

  // 4. Something new, only when nothing above applies. A topic learned today stays on the list either way.
  const practicing = items.some((i) => i.key.startsWith("practice:"));
  const learned = (t: OutlineTopic) =>
    state.reviewedToday.includes(t.id) || (!practicing && quizzed.has(t.id));
  const recent =
    enrolled.map((e) => e.course).find((c) => c.units.some((u) => u.id === lastUnit)) ?? enrolled[0]?.course;
  const unit = recent && (recent.units.find((u) => u.id === lastUnit) ?? currentUnit(recent, state));
  const places = enrolled.flatMap(({ course }) => course.units.map((u) => ({ course, unit: u })));
  const here = recent && unit ? [{ course: recent, unit }] : [];
  const all = [...here, ...places].flatMap((p) => p.unit.topics.map((topic) => ({ ...p, topic })));
  const done = all.find((x) => learned(x.topic));
  const next = all
    .slice(0, unit?.topics.length ?? 0)
    .find((x) => levelOf(x.topic) === "not_started" && !state.reviewed.includes(x.topic.id));
  const learn = done ?? (items.length === 0 ? next : undefined);
  if (learn)
    add({
      key: `learn:${learn.topic.id}`,
      label: `Learn ${learn.topic.title}`,
      detail: learn.course.title,
      minutes: LEARN_MINUTES,
      href: `/c/${learn.course.id}/${learn.unit.slug}/learn/${learn.topic.slug}`,
      done: !!done,
    });

  return { items, minutes: items.reduce((sum, i) => sum + (i.done ? 0 : i.minutes), 0) };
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
