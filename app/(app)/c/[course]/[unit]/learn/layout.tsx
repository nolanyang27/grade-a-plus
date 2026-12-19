import { notFound } from "next/navigation";
import { TopicList } from "@/components/learn/topic-list";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { unitState } from "@/lib/state";

export default async function LearnLayout({ params, children }: LayoutProps<"/c/[course]/[unit]/learn">) {
  const [user, { course, unit }] = await Promise.all([requireUser(), params]);
  const found = await getUnit(course, unit, user.isAdmin);
  if (!found) notFound();
  const state = await unitState(found.unit.id);
  const topics = found.unit.topics.map((t) => ({
    slug: t.slug,
    number: t.number,
    title: t.title,
    level: state.mastery[t.id],
    reviewed: state.reviewed.includes(t.id),
  }));
  return (
    <div className="mx-auto w-full max-w-[1040px] gap-12 px-5 pt-6 pb-16 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:pt-10 print:block">
      <TopicList base={`/c/${course}/${unit}/learn`} topics={topics} />
      <article className="min-w-0">{children}</article>
    </div>
  );
}
