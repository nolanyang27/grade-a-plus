import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LearnFrame } from "@/components/learn/frame";
import { Prose } from "@/components/learn/prose";
import { Timeline } from "@/components/learn/timeline";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { guideMinutes, guideTopics } from "@/lib/content/guide";
import { isProficient } from "@/lib/learning/mastery";
import { unitState } from "@/lib/state";

type Props = PageProps<"/c/[course]/[unit]/learn">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return { title: found ? `Learn · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Learn" };
}

const BREAK = "mt-8 border-t pt-6 print:mt-3 print:pt-3";
const SERIF = "text-17 font-serif leading-relaxed print:text-15 print:leading-snug";

export default async function StudyGuide({ params }: Props) {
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
  const sections = [
    { id: "big_picture", label: "The big picture" },
    ...(unit.timeline.length ? [{ id: "timeline_", label: "Timeline" }] : []),
    { id: "on_the_test", label: "What's on the test" },
    ...unit.topics.map((t) => ({ id: t.slug, label: `${t.number} ${t.title}` })),
    ...(unit.formulas.length ? [{ id: "formula_sheet", label: "Formula sheet" }] : []),
  ];
  return (
    <LearnFrame base={base} unit={unit} state={state} sections={sections} minutes={guideMinutes(unit)}>
      <div className="guide max-w-[40.5rem] print:max-w-none">
        <h1 className="text-28">Study guide</h1>
        <p className="no-print text-muted mt-1">
          The whole unit on one page. Open a topic for its full notes.
        </p>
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
                    <p className={`mt-1 ${SERIF}`}>{s.body}</p>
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
          <section className={BREAK}>
            <h2 id="on_the_test" className="text-20">
              What&apos;s on the test
            </h2>
            <ul
              className={`marker:text-muted mt-4 list-disc space-y-2 pl-5 print:mt-2 print:space-y-1 ${SERIF}`}
            >
              {unit.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </section>
          {guideTopics(unit).map(({ topic, terms, tips, mistakes }) => (
            <section key={topic.id} className={BREAK}>
              <div className="flex items-baseline justify-between gap-4">
                <h2 id={topic.slug} className="text-20 min-w-0 wrap-anywhere">
                  {topic.number} {topic.title}
                </h2>
                <Link
                  href={`${base}/${topic.slug}`}
                  className="link no-print -my-3 inline-flex min-h-11 shrink-0 items-center"
                >
                  Full notes<span className="sr-only"> for {topic.title}</span>
                </Link>
              </div>
              {topic.dates && <p className="num text-muted mt-1">{topic.dates}</p>}
              {topic.status !== "verified" && <p className="mt-2 font-semibold">Not yet verified.</p>}
              <p className={`mt-3 ${SERIF}`}>{topic.summary ?? topic.focus}</p>
              {terms.length > 0 && (
                <dl className="mt-5 space-y-3 print:mt-2 print:space-y-1">
                  {terms.map((t) => (
                    <div
                      key={t.id}
                      className="grid break-inside-avoid gap-x-6 sm:grid-cols-[10rem_1fr] print:grid-cols-[7rem_1fr] print:gap-x-3"
                    >
                      <dt className="font-semibold">{t.term}</dt>
                      <dd>{t.definition}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {tips.length > 0 && (
                <div className={`print:[&>aside]:my-2 ${SERIF}`}>
                  <Prose nodes={[{ t: "tip", c: tips }]} terms={unit.terms} />
                </div>
              )}
              {mistakes.length > 0 && (
                <div className={`mistakes mt-6 print:mt-2 ${SERIF}`}>
                  <h3 className="text-15 font-sans">Common mistakes</h3>
                  <Prose nodes={mistakes} terms={unit.terms} />
                </div>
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
                      {f.note && <span className="text-13 text-muted block">{f.note}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        {unit.topics[0] && (
          <Link href={`${base}/${unit.topics[0].slug}`} className="btn btn-primary no-print mt-12">
            Start with {unit.topics[0].title}
          </Link>
        )}
      </div>
    </LearnFrame>
  );
}
