import type { Course, Status, Unit } from "@/lib/content/types";

const ORDER: Status[] = ["verified", "review", "draft"];
const NAMES = { verified: "verified", review: "in review", draft: "draft" };
export const statusName = (status: Status) => NAMES[status].replace(/^./, (c) => c.toUpperCase());

/** "8 verified, 2 in review" */
export function statusCounts(items: { status: Status }[]): string {
  const counts = ORDER.map((s) => [items.filter((i) => i.status === s).length, NAMES[s]] as const);
  return (
    counts
      .filter(([n]) => n)
      .map(([n, name]) => `${n} ${name}`)
      .join(", ") || "None"
  );
}

export type ToRead = { id: string; label: string; href: string };
/** Everything in a unit still marked `review`, with a page where an admin can read it. */
export function toRead(course: Course, unit: Unit): ToRead[] {
  const learn = `/c/${course.id}/${unit.slug}/learn`;
  const plain = (q: Unit["questions"][number]["prompt"]) =>
    typeof q === "string" ? q : q.map((part) => (typeof part === "string" ? part : "[math]")).join("");
  return [
    ...(unit.status === "review" ? [{ id: unit.id, label: "Unit overview", href: learn }] : []),
    ...unit.topics
      .filter((t) => t.status === "review")
      .map((t) => ({ id: t.id, label: `${t.number} ${t.title}`, href: `${learn}/${t.slug}` })),
    ...unit.questions
      .filter((q) => q.status === "review")
      .map((q) => ({ id: q.id, label: plain(q.prompt), href: `/admin/questions/${q.id}` })),
  ];
}
