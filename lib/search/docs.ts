import { filterCourse } from "@/lib/content/compile-filter";
import type { Course } from "@/lib/content/types";
import { topicName } from "@/lib/format";

export type DocType = "course" | "unit" | "topic" | "term" | "person" | "event" | "page";

/** Everything the browser gets: names and where they live. Never a question, answer, or explanation. */
export type SearchDoc = {
  id: string;
  type: DocType;
  title: string;
  /** Other names for the same thing. */
  also?: string;
  /** Shown in muted text: the course, the unit, sometimes a year. */
  context?: string;
  href: string;
};

/** The search index for one course, from verified content only, even for admins and in development. */
export function searchDocs(input: Course): SearchDoc[] {
  const course = filterCourse(input, ["verified"]);
  if (!course) return [];
  const home = `/c/${course.id}`;
  return [
    {
      id: course.id,
      type: "course",
      title: course.title,
      also: course.shortTitle,
      context: course.level,
      href: home,
    },
    ...course.units.flatMap((unit): SearchDoc[] => {
      const learn = `${home}/${unit.slug}/learn`;
      const context = `${course.shortTitle} · Unit ${unit.number}`;
      const topicUrl = new Map(unit.topics.map((t) => [t.id, `${learn}/${t.slug}`]));
      return [
        {
          id: unit.id,
          type: "unit",
          title: `Unit ${unit.number}: ${unit.title}`,
          also: unit.subtitle,
          context: course.shortTitle,
          href: learn,
        },
        ...unit.topics.map((t): SearchDoc => ({
          id: t.id,
          type: "topic",
          title: topicName(t),
          context,
          href: topicUrl.get(t.id)!,
        })),
        ...unit.terms.map((t): SearchDoc => ({
          id: `${unit.id}.term.${t.slug}`,
          type: t.kind === "person" || t.kind === "event" ? t.kind : "term",
          title: t.term,
          also: t.aliases.join(", ") || undefined,
          context,
          href: `${topicUrl.get(t.topicId)}#${t.slug}`,
        })),
        ...unit.timeline.map((e): SearchDoc => ({
          id: `${unit.id}.timeline.${e.id}`,
          type: "event",
          title: e.label,
          context: `${context} · ${/^\d{4}(?=-)/.exec(e.date)?.[0] ?? e.date}`,
          href: topicUrl.get(e.topicId)!,
        })),
      ];
    }),
  ];
}
