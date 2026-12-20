import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuizPage } from "@/components/practice/quiz-page";
import { StartCard } from "@/components/practice/start-card";
import { Empty } from "@/components/ui/empty";
import { MasteryIcon } from "@/components/ui/mastery";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { plural, topicName } from "@/lib/format";
import { sortDeck } from "@/lib/learning/cards";
import { ultraOpen } from "@/lib/learning/mastery";
import { FIX, pickTopicQuiz, pickUltra, pickUnitTest, ULTRA_PACE } from "@/lib/practice/choose";
import { param } from "@/lib/practice/params";
import { bestUltra, finishedTest } from "@/lib/practice/session";
import { unitState } from "@/lib/state";

type Props = PageProps<"/c/[course]/[unit]/practice">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return { title: found ? `Practice · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Practice" };
}

export default async function Practice({ params, searchParams }: Props) {
  const [user, { course: courseId, unit: slug }, search] = await Promise.all([
    requireUser(),
    params,
    searchParams,
  ]);
  const found = await getUnit(courseId, slug, user.isAdmin);
  if (!found) notFound();
  const { course, unit } = found;
  const base = `/c/${course.id}/${unit.slug}/practice`;

  const session = param(search, "session");
  if (session)
    return (
      <div className="page">
        <QuizPage user={user} session={session} timer={param(search, "timer") === "1"} place="unit" />
      </div>
    );

  const [state, next, best] = await Promise.all([
    unitState(unit.id),
    finishedTest(unit.id),
    bestUltra(user, unit.id),
  ]);
  const mistakes = state.mistakes.filter((id) => unit.questions.some((q) => q.id === id)).length;
  const quizSize = (topicId: string) =>
    pickTopicQuiz(
      unit.questions.filter((q) => q.topicId === topicId),
      {},
    ).length;
  const testSize = pickUnitTest(unit.questions, {}, {}, next).length;
  const ultraSize = pickUltra(unit.questions, {}).length;
  const ultra = ultraOpen(unit, state.mastery);
  const ultraRules = `The hardest questions, ${plural((ultraSize * ULTRA_PACE) / 60, "minute")}`;
  const back = { href: base, label: "Back" };

  const topic = unit.topics.find((t) => t.slug === param(search, "topic"));
  const starting = param(search, "start");
  const card =
    topic && quizSize(topic.id) ? (
      <StartCard
        title={`Quiz: ${topic.title}`}
        questions={quizSize(topic.id)}
        input={{ kind: "topic_quiz", topic: topic.id }}
        back={back}
      />
    ) : starting === "test" && testSize ? (
      <StartCard
        title={`Unit ${unit.number} test`}
        questions={testSize}
        input={{ kind: "unit_test", unit: unit.id }}
        back={back}
      />
    ) : starting === "mistakes" && mistakes ? (
      <StartCard
        title="Fix your mistakes"
        questions={Math.min(FIX, mistakes)}
        input={{ kind: "mistakes", from: "unit", unit: unit.id }}
        back={back}
      />
    ) : starting === "ultra" && ultra ? (
      <StartCard
        title={`Unit ${unit.number}, ultra hard`}
        questions={ultraSize}
        note={`${ultraRules}.`}
        input={{ kind: "ultra", unit: unit.id }}
        back={back}
      />
    ) : null;
  if (card) return <div className="page">{card}</div>;

  const deck = sortDeck(unit.cards, state.cards);
  return (
    <div className="page space-y-12">
      <h1 className="sr-only">Practice</h1>
      {unit.questions.length === 0 && unit.cards.length === 0 && (
        <Empty>No practice for this unit yet.</Empty>
      )}

      {unit.questions.length > 0 && (
        <section>
          <h2 className="text-20">Topic quizzes</h2>
          <ul className="mt-3 divide-y border-y">
            {unit.topics.map((t) => {
              const size = quizSize(t.id);
              return (
                <li key={t.id} className="flex min-h-17 items-center gap-3 py-2">
                  <MasteryIcon level={state.mastery[t.id]} />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-15">{topicName(t)}</h3>
                    <p className="text-13 text-muted">
                      {size ? plural(size, "question") : "No questions yet"}
                    </p>
                  </div>
                  {size > 0 && (
                    <Link href={`${base}?topic=${t.slug}`} className="btn" aria-label={`Practice ${t.title}`}>
                      Practice
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {testSize > 0 && (
        <Row
          title="Unit test"
          text={plural(testSize, "question")}
          href={`${base}?start=test`}
          action="Take the test"
        />
      )}

      {ultraSize > 0 && (
        <Row
          title="Ultra hard"
          text={
            !ultra
              ? "Opens when every topic is Mastered"
              : best
                ? `${ultraRules}. Best: ${best.score} of ${best.total}`
                : ultraRules
          }
          href={ultra ? `${base}?start=ultra` : undefined}
          action="Try it"
        />
      )}

      {unit.cards.length > 0 && (
        <Row
          title="Flashcards"
          text={
            <>
              Due now: <span className="num text-text">{deck.due.length}</span>, new:{" "}
              <span className="num text-text">{deck.fresh.length}</span>
            </>
          }
          href={`${base}/flashcards`}
          action="Study flashcards"
        />
      )}

      {unit.questions.length > 0 && (
        <Row
          title="Mistakes in this unit"
          text={mistakes ? `${plural(mistakes, "question")} to fix.` : "None right now"}
          href={mistakes ? `${base}?start=mistakes` : undefined}
          action="Fix them"
        />
      )}
    </div>
  );
}

const Row = ({
  title,
  text,
  href,
  action,
}: {
  title: string;
  text: React.ReactNode;
  href?: string;
  action: string;
}) => (
  <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
    <div>
      <h2 className="text-20">{title}</h2>
      <p className="text-muted mt-1">{text}</p>
    </div>
    {href && (
      <Link href={href} className="btn">
        {action}
      </Link>
    )}
  </section>
);
