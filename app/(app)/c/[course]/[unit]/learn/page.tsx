import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Timeline } from "@/components/learn/timeline";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { isProficient } from "@/lib/learning/mastery";
import { unitState } from "@/lib/state";

type Props = PageProps<"/c/[course]/[unit]/learn">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return { title: found ? `Learn · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Learn" };
}

export default async function UnitOverview({ params }: Props) {
  const [user, { course, unit: slug }] = await Promise.all([requireUser(), params]);
  const found = await getUnit(course, slug, user.isAdmin);
  if (!found) notFound();
  const { unit } = found;
  const state = await unitState(unit.id);
  const base = `/c/${course}/${slug}/learn`;
  const topicLink = (id: string) => {
    const t = unit.topics.find((x) => x.id === id)!;
    return { href: `${base}/${t.slug}`, label: `${t.number} ${t.title}` };
  };
  return (
    <div className="max-w-[68ch]">
      <h1 className="text-20">The big picture</h1>
      <ol className="mt-5 space-y-6">
        {unit.bigPicture.map((s, i) => (
          <li key={i} className="grid grid-cols-[28px_1fr]">
            <span aria-hidden className="num text-muted pt-px">
              {i + 1}
            </span>
            <div>
              <h2 className="text-17">{s.title}</h2>
              <p className="text-17 mt-1 font-serif leading-relaxed">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      {unit.timeline.length > 0 && (
        <section className="mt-12">
          <h2 className="text-20">Timeline</h2>
          <Timeline
            events={unit.timeline.map((e) => ({
              ...topicLink(e.topicId),
              id: e.id,
              date: e.date,
              text: e.label,
              done: isProficient(state.mastery[e.topicId]),
            }))}
          />
        </section>
      )}
      <section className="mt-12">
        <h2 className="text-20">What&apos;s on the test</h2>
        <ul className="text-17 marker:text-muted mt-4 list-disc space-y-2 pl-5 font-serif leading-relaxed">
          {unit.objectives.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </section>
      {unit.formulas.length > 0 && (
        <section className="mt-12">
          <h2 className="text-20">Formula sheet</h2>
          <dl className="mt-4 divide-y border-y">
            {unit.formulas.map((f) => (
              <div key={f.id} className="grid items-center gap-x-6 py-3 sm:grid-cols-[1fr_1.4fr]">
                <dt className="font-semibold">{f.name}</dt>
                <dd>
                  <span className="text-17" dangerouslySetInnerHTML={{ __html: f.html }} />
                  {f.note && <span className="text-13 text-muted block">{f.note}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {unit.topics[0] && (
        <Link href={`${base}/${unit.topics[0].slug}`} className="btn btn-primary no-print mt-12">
          Start with {unit.topics[0].title}
        </Link>
      )}
    </div>
  );
}
