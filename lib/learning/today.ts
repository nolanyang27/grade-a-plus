import type { Course } from "@/lib/content/types";
import { pacificToday } from "@/lib/format";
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

/** Finished items always stay. Unfinished ones fill the room that's left, in order. */
function choose(items: TodayItem[]): TodayItem[] {
  const kept = new Set(items.filter((i) => i.done).slice(0, MAX_ITEMS));
  let total = [...kept].reduce((sum, i) => sum + i.minutes, 0);
  for (const item of items) {
    if (item.done) continue;
    if (kept.size >= MAX_ITEMS || (kept.size > 0 && total + item.minutes > MAX_MINUTES)) break;
    kept.add(item);
    total += item.minutes;
  }
  return items.filter((i) => kept.has(i));
}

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
  const levelOf = (topic: OutlineTopic) => state.mastery[topic.id] ?? "not_started";
  const items: TodayItem[] = [];

  // 1. Flashcards due in their courses.
  const deck = new Set(enrolled.flatMap(({ course }) => course.units.flatMap((u) => [...u.cards])));
  const cards = state.cards.filter((c) => deck.has(c.id));
  const goal = Math.min(CARDS.cap, cards.length + state.cardReviewsToday);
  if (goal > 0) {
    const left = Math.min(cards.length, Math.max(0, goal - state.cardReviewsToday));
    const shown = left || goal;
    items.push({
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
    items.push({
      key: "mistakes",
      label: fixed ? "Fix questions from your mistakes" : `Fix ${count} questions from your mistakes`,
      minutes: minutesFor(count, MISTAKES.minutes),
      href: "/review?start=mistakes",
      done: fixed,
    });
  }

  // 3. The weakest topic for each test coming up, soonest first. Any topic quiz in the course checks it off.
  const tests = enrolled
    .flatMap(({ course, testDate }) => {
      const days = testDate ? daysBetween(today, testDate) : -1;
      return days >= 0 && days <= TEST_WINDOW_DAYS ? [{ course, days }] : [];
    })
    .sort((a, b) => a.days - b.days);
  let testComing = false;
  for (const { course, days } of tests) {
    const unit = currentUnit(course, state, lastUnit);
    const finished = course.units.flatMap((u) =>
      u.topics.filter((t) => quizzed.has(t.id)).map((topic) => ({ unit: u, topic })),
    );
    const weakest = (unit?.topics ?? [])
      .filter((t) => t.quiz)
      .sort(
        (a, b) =>
          rank(levelOf(a)) - rank(levelOf(b)) ||
          (state.practicedAt[a.id] ?? "").localeCompare(state.practicedAt[b.id] ?? ""),
      )[0];
    const pick = finished[0] ?? (unit && weakest && { unit, topic: weakest });
    if (!pick) continue;
    testComing = true;
    const level = levelOf(pick.topic);
    const several = finished.length > 1;
    items.push({
      key: `practice:${course.id}`,
      label: several ? `Practice ${finished.length} topics` : `Practice ${pick.topic.title}`,
      detail: `${level === "not_started" ? "Not started yet." : `You're at ${LEVEL_LABEL[level]}.`} ${countdown(days)}`,
      minutes: QUIZ_MINUTES,
      href: several
        ? `/c/${course.id}/${pick.unit.slug}/practice`
        : `/c/${course.id}/${pick.unit.slug}/practice?topic=${pick.topic.slug}`,
      done: finished.length > 0,
    });
  }

  // 4. Something new, only if nothing above. Once it's finished it stays, whatever today's studying adds above it.
  // Cards due before today and tests can't have come from today's studying. Other lines might have.
  const busyAlready = testComing || cards.some((c) => pacificToday(new Date(c.due)) < today);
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
    });
  }

  const chosen = choose(items);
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
