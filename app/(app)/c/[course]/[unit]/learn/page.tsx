import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnFrame } from "@/components/learn/frame";
import { RichText } from "@/components/learn/prose";
import { Timeline } from "@/components/learn/timeline";
import { requireUser } from "@/lib/auth";
import { getUnit, unitIdOf } from "@/lib/content";
import { guideMinutes, guideTopics } from "@/lib/content/guide";
import { early, unitState } from "@/lib/state";
import { topicName } from "@/lib/format";

type Props = PageProps<"/c/[course]/[unit]/learn">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return { title: found ? `Learn · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Learn" };
}

const BREAK = "mt-8 border-t pt-6 print:mt-3 print:pt-3";
const SERIF = "text-17 font-serif leading-relaxed print:text-15 print:leading-snug";

export default async function StudyGuide({ params }: Props) {
  const { course, unit: slug } = await params;
  await early(() => unitState(unitIdOf(course, slug)));
  const user = await requireUser();
  const found = await getUnit(course, slug, user.isAdmin);
  if (!found) notFound();
  const { unit } = found;
  const state = await unitState(unit.id);
  const base = `/c/${course}/${slug}/learn`;
  const sections = [
    { id: "big_picture", label: "The big picture" },
    ...(unit.timeline.length ? [{ id: "timeline_", label: "Timeline" }] : []),
    ...unit.topics.map((t) => ({ id: t.slug, label: topicName(t) })),
    ...(unit.formulas.length ? [{ id: "formula_sheet", label: "Formula sheet" }] : []),
  ];
  return (
    <LearnFrame base={base} unit={unit} state={state} sections={sections} minutes={guideMinutes(unit)}>
      <div className="guide max-w-[52rem] print:max-w-none">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-28">Study guide</h1>
          {unit.cheatSheet && (
            <Link href={`/c/${course}/${slug}/cheat-sheet`} className="btn no-print">
              Cheat sheet
            </Link>
          )}
        </div>
        <div data-sections>
          <section className="mt-8 print:mt-4">
            <h2 id="big_picture" className="text-20">
              The big picture
            </h2>
            <ol className="mt-4 space-y-5 print:mt-2 print:space-y-2">
              {unit.bigPicture.map((s, i) => (
                <li key={i} className="grid grid-cols-[28px_1fr]">
                  <span aria-hidden className="num text-muted pt-px">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-17">{s.title}</h3>
                    <p className={`mt-1 ${SERIF}`}>
                      <RichText value={s.body} />
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          {unit.timeline.length > 0 && (
            <section className={BREAK}>
              <h2 id="timeline_" className="text-20">
                Timeline
              </h2>
              <Timeline events={unit.timeline} />
            </section>
          )}
          {guideTopics(unit).map(({ topic, points, terms }) => (
            <section key={topic.id} className={BREAK}>
              <div className="flex items-baseline justify-between gap-4">
                <h2 id={topic.slug} className="text-20 min-w-0 wrap-anywhere">
                  {topicName(topic)}
                </h2>
                <Link
                  href={`${base}/${topic.slug}`}
                  className="link no-print -my-3 inline-flex min-h-11 shrink-0 items-center"
                >
                  Full notes<span className="sr-only"> for {topic.title}</span>
                </Link>
              </div>
              {topic.dates && <p className="num text-muted mt-1">{topic.dates}</p>}
              <ul
                className={`marker:text-muted mt-3 list-disc space-y-1.5 pl-5 print:mt-2 print:space-y-1 ${SERIF}`}
              >
                {points.map((point, i) => (
                  <li key={i}>
                    <RichText value={point} />
                  </li>
                ))}
              </ul>
              {terms.length > 0 && (
                <dl className="mt-5 space-y-3 print:mt-2 print:space-y-1">
                  {terms.map((t) => (
                    <div
                      key={t.id}
                      className="grid break-inside-avoid gap-x-6 sm:grid-cols-[10rem_1fr] print:grid-cols-[10rem_1fr] print:gap-x-3"
                    >
                      <dt className="font-semibold">{t.term}</dt>
                      <dd>
                        <RichText value={t.definition} />
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          ))}
          {unit.formulas.length > 0 && (
            <section className={BREAK}>
              <h2 id="formula_sheet" className="text-20">
                Formula sheet
              </h2>
              <dl className="mt-4 divide-y border-y">
                {unit.formulas.map((f) => (
                  <div key={f.id} className="grid items-center gap-x-6 py-3 sm:grid-cols-[1fr_1.4fr]">
                    <dt className="font-semibold">{f.name}</dt>
                    <dd>
                      <span className="text-17" dangerouslySetInnerHTML={{ __html: f.html }} />
                      {f.note && (
                        <span className="text-13 text-muted block">
                          <RichText value={f.note} />
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        {unit.topics[0] && (
          <Link href={`${base}/${unit.topics[0].slug}`} className="btn btn-primary no-print mt-12">
            Start {unit.topics[0].number}
          </Link>
        )}
      </div>
    </LearnFrame>
  );
}
