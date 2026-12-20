import { plural } from "@/lib/format";
import type { HomeState } from "@/lib/state";
import { LEVEL_LABEL } from "./mastery";
import { currentUnit, type OutlineCourse } from "./today";

export type NextTopic = { id: string; label: string; detail: string; href: string };

const SHOWN = 3;

/**
 * The topics to study next, weakest first: ones at Learning, then Proficient ones with mistakes to fix. The most
 * mistakes come first at each level, then the one practiced longest ago. Any room left goes to the next new topics in
 * the unit they're on. `skip` is what Today already lists.
 */
export function studyNext(
  state: HomeState,
  outline: OutlineCourse[],
  skip: Set<string>,
  lastUnit?: string | null,
): NextTopic[] {
  const courses = state.enrollments.flatMap((e) => outline.find((c) => c.id === e.course) ?? []);
  const missed = new Set(state.mistakes.map((m) => m.id));
  const weak = courses
    .flatMap((course) =>
      course.units.flatMap((unit) =>
        unit.topics.map((topic) => ({
          topic,
          level: state.mastery[topic.id] ?? "not_started",
          mistakes: [...topic.questions].filter((q) => missed.has(q)).length,
          at: state.practicedAt[topic.id] ?? "",
          base: `/c/${course.id}/${unit.slug}`,
        })),
      ),
    )
    .filter(
      (t) =>
        t.topic.quiz > 0 &&
        !skip.has(t.topic.id) &&
        (t.level === "familiar" || (t.level === "proficient" && t.mistakes > 0)),
    )
    .sort(
      (a, b) =>
        Number(a.level === "proficient") - Number(b.level === "proficient") ||
        b.mistakes - a.mistakes ||
        a.at.localeCompare(b.at),
    )
    .slice(0, SHOWN)
    .map(({ topic, level, mistakes, base }) => ({
      id: topic.id,
      label: topic.title,
      detail: `${LEVEL_LABEL[level]}${mistakes ? `, ${plural(mistakes, "mistake")} to fix` : ""}`,
      href: `${base}/practice?topic=${topic.slug}`,
    }));
  const recent = courses.find((c) => c.units.some((u) => u.id === lastUnit)) ?? courses[0];
  const unit = recent && currentUnit(recent, state, lastUnit);
  const fresh = (unit?.topics ?? [])
    .filter((t) => !state.mastery[t.id] && !skip.has(t.id))
    .slice(0, SHOWN - weak.length)
    .map((t) => ({
      id: t.id,
      label: t.title,
      detail: "New",
      href: `/c/${recent!.id}/${unit!.slug}/learn/${t.slug}`,
    }));
  return [...weak, ...fresh];
}
