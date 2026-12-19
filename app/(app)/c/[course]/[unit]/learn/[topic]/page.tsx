import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnFrame } from "@/components/learn/frame";
import { Prose } from "@/components/learn/prose";
import { TopicActions } from "@/components/learn/topic-actions";
import { ReportMistake } from "@/components/report-mistake";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { topicMinutes, topicSections } from "@/lib/content/guide";
import { unitState } from "@/lib/state";

type Props = PageProps<"/c/[course]/[unit]/learn/[topic]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit, topic } = await params;
  const found = await getUnit(course, unit);
  const t = found?.unit.topics.find((x) => x.slug === topic);
  return { title: found && t ? `${t.number} ${t.title} · ${found.course.shortTitle}` : "Learn" };
}

const BREAK = "mt-10 border-t pt-8 print:mt-5 print:pt-4";

export default async function TopicPage({ params }: Props) {
  const [user, { course, unit: unitSlug, topic: slug }] = await Promise.all([requireUser(), params]);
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
  const checked = topic.checks.pass3?.at;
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
      <h1 className="text-28">
        {topic.number} {topic.title}
      </h1>
      {topic.dates && <p className="num text-muted mt-1">{topic.dates}</p>}
      {topic.status !== "verified" && <p className="mt-4 border-l-2 pl-3 font-semibold">Not yet verified.</p>}
      <p className="text-20 mt-5 max-w-[32em] font-serif">{topic.focus}</p>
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
            <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Key terms">
              <table className="w-full min-w-[36rem] border-collapse">
                <thead>
                  <tr className="text-muted text-left">
                    <th scope="col" className="border-b py-2 pr-5 font-normal">
                      Term
                    </th>
                    <th scope="col" className="border-b py-2 pr-5 font-normal">
                      What it is
                    </th>
                    <th scope="col" className="border-b py-2 font-normal">
                      Why it matters
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {terms.map((t) => (
                    <tr key={t.id} id={t.slug} className="align-top">
                      <th scope="row" className="w-44 border-b py-3 pr-5 text-left font-semibold">
                        {t.term}
                        {t.mustKnow && (
                          <span
                            role="img"
                            aria-label="Must know"
                            title="Must know"
                            className="bg-text ml-2 inline-block size-1.5 rounded-full align-middle"
                          />
                        )}
                      </th>
                      <td className="border-b py-3 pr-5">{t.definition}</td>
                      <td className="text-muted border-b py-3">{t.whyItMatters}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-13 text-muted mt-2">
              <span aria-hidden className="bg-text mr-1.5 inline-block size-1.5 rounded-full align-middle" />
              Must know for the test
            </p>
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
          {checked && (
            <p className="mt-3">
              Checked three times. Last checked{" "}
              {new Date(checked).toLocaleDateString("en-US", {
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              })}
              .
            </p>
          )}
        </section>
      </div>
      <div className="mt-10 border-t pt-6">
        <TopicActions
          topicId={topic.id}
          reviewed={state.reviewed.includes(topic.id)}
          practice={
            unit.questions.some((q) => q.topicId === topic.id) ? `${base}/practice?topic=${topic.slug}` : null
          }
          plain={`${topic.number} ${topic.title}\n${topic.focus}\n\n${topic.plain}${terms.length ? `\n\nKey terms\n${terms.map((t) => `• ${t.term}: ${t.definition}. ${t.whyItMatters}.`).join("\n")}` : ""}\n`}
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
            {previous.number} {previous.title}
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
            {next.number} {next.title}
          </Link>
        )}
      </nav>
    </LearnFrame>
  );
}
