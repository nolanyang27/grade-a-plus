import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnFrame } from "@/components/learn/frame";
import { Prose, RichText } from "@/components/learn/prose";
import { TopicActions } from "@/components/learn/topic-actions";
import { ReportMistake } from "@/components/report-mistake";
import { requireUser } from "@/lib/auth";
import { getUnit, unitIdOf } from "@/lib/content";
import { richText, topicMinutes, topicSections } from "@/lib/content/guide";
import { early, unitState } from "@/lib/state";
import { topicName } from "@/lib/format";

type Props = PageProps<"/c/[course]/[unit]/learn/[topic]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit, topic } = await params;
  const found = await getUnit(course, unit);
  const t = found?.unit.topics.find((x) => x.slug === topic);
  return { title: found && t ? `${topicName(t)} · ${found.course.shortTitle}` : "Learn" };
}

const BREAK = "mt-10 border-t pt-8 print:mt-5 print:pt-4";

export default async function TopicPage({ params }: Props) {
  const { course, unit: unitSlug, topic: slug } = await params;
  await early(() => unitState(unitIdOf(course, unitSlug)));
  const user = await requireUser();
  const found = await getUnit(course, unitSlug, user.isAdmin);
  const index = found?.unit.topics.findIndex((t) => t.slug === slug) ?? -1;
  if (!found || index < 0) notFound();
  const { unit } = found;
  const topic = unit.topics[index]!;
  const state = await unitState(unit.id);
  const terms = unit.terms.filter((t) => t.topicId === topic.id);
  const base = `/c/${course}/${unitSlug}`;
  const previous = unit.topics[index - 1];
  const next = unit.topics[index + 1];
  const notes = topicSections(topic.body);
  const sections = [
    ...notes,
    ...(terms.length ? [{ id: "key_terms", label: "Key terms" }] : []),
    { id: "all_sources", label: "Sources" },
  ];
  return (
    <LearnFrame
      base={`${base}/learn`}
      unit={unit}
      state={state}
      current={topic.id}
      sections={sections}
      minutes={topicMinutes(topic, terms)}
    >
      <Link
        href={`${base}/learn#${topic.slug}`}
        className="link no-print text-muted -mt-3 inline-flex min-h-11 items-center"
      >
        Back to study guide
      </Link>
      <h1 className="text-28">{topicName(topic)}</h1>
      {topic.dates && <p className="num text-muted mt-1">{topic.dates}</p>}
      <div data-sections>
        {notes.map((s) => (
          <section key={s.id} className={BREAK}>
            <div className="reading">
              <h2 id={s.id}>
                <Prose nodes={s.heading} terms={unit.terms} />
              </h2>
              <div className={s.kind}>
                <Prose nodes={s.nodes} terms={unit.terms} />
              </div>
            </div>
          </section>
        ))}
        {terms.length > 0 && (
          <section className={BREAK}>
            <h2 id="key_terms" className="text-20">
              Key terms
            </h2>
            <dl className="mt-4 divide-y border-y">
              {terms.map((t) => (
                <div key={t.id} id={t.slug} className="grid gap-x-6 py-3 sm:grid-cols-[12rem_1fr]">
                  <dt className="font-semibold">{t.term}</dt>
                  <dd>
                    <RichText value={t.definition} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section className={`text-13 text-muted ${BREAK}`}>
          <h2 id="all_sources" className="text-20 text-text">
            Sources
          </h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {topic.sources.map((s, i) => (
              <li key={i} id={`source-${i + 1}`}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="link">
                    {s.label}
                  </a>
                ) : (
                  s.label
                )}
                {s.locator && `, ${s.locator}`}
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className="mt-10 border-t pt-6">
        <TopicActions
          topicId={topic.id}
          reviewed={state.reviewed.includes(topic.id)}
          practice={
            unit.questions.some((q) => q.topicId === topic.id) ? `${base}/practice?topic=${topic.slug}` : null
          }
          plain={`${topicName(topic)}\n\n${topic.plain}${terms.length ? `\n\nKey terms\n${terms.map((t) => `• ${t.term}: ${richText(t.definition)}`).join("\n")}` : ""}\n`}
        />
        <ReportMistake target={topic.id} />
      </div>
      <nav aria-label="More topics" className="no-print mt-6 grid gap-3 sm:grid-cols-2">
        {previous ? (
          <Link
            href={`${base}/learn/${previous.slug}`}
            prefetch
            className="rounded-card hover:bg-surface border p-4"
          >
            <span className="text-13 text-muted block">Previous</span>
            {topicName(previous)}
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
        {next && (
          <Link
            href={`${base}/learn/${next.slug}`}
            prefetch
            className="rounded-card hover:bg-surface border p-4 sm:text-right"
          >
            <span className="text-13 text-muted block">Next</span>
            {topicName(next)}
          </Link>
        )}
      </nav>
    </LearnFrame>
  );
}
