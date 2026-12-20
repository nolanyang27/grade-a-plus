import type { Course, Status } from "./types";

/** Keeps only what may be shown: verified always, `review` for admins, `draft` in local development. */
export function filterCourse(course: Course, allowed: Status[]): Course | null {
  const ok = (status: Status) => allowed.includes(status);
  if (!ok(course.status)) return null;
  const units = course.units.flatMap((u) => {
    if (!ok(u.status)) return [];
    const topics = u.topics.filter((t) => ok(t.status));
    if (!topics.length) return [];
    const has = (x: { topicId: string }) => topics.some((t) => t.id === x.topicId);
    return [{
      ...u, topics, terms: u.terms.filter(has), cards: u.cards.filter(has), questions: u.questions.filter((q) => ok(q.status) && has(q)),
      cheatSheet: u.cheatSheet && ok(u.cheatSheet.status) ? u.cheatSheet : undefined,
      timeline: u.timeline.filter(has), processes: u.processes.filter(has), formulas: u.formulas.filter(has),
    }];
  });
  return { ...course, units };
}
