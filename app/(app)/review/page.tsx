import type { Metadata } from "next";
import Link from "next/link";
import { RichText } from "@/components/learn/prose";
import { Flashcards } from "@/components/practice/flashcards";
import { QuizPage } from "@/components/practice/quiz-page";
import { ReviewFilter } from "@/components/practice/review-filter";
import { StartCard } from "@/components/practice/start-card";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { findUnit, getCourses } from "@/lib/content";
import { plural, topicName } from "@/lib/format";
import { SECONDS_PER_CARD, SITTING } from "@/lib/learning/cards";
import { FIX, STARRED } from "@/lib/practice/choose";
import { dueDeck, starredDeck } from "@/lib/practice/deck";
import { param } from "@/lib/practice/params";
import { mistakesIn, questions } from "@/lib/practice/session";
import { allStars } from "@/lib/stars";
import { early, homeState } from "@/lib/state";

export const metadata: Metadata = { title: "Review" };
const SHOWN = 20;
const back = { href: "/review", label: "Back to review" };

export default async function Review({ searchParams }: PageProps<"/review">) {
  const search = await searchParams;
  const session = param(search, "session");
  if (!session) await early(homeState);
  const user = await requireUser();
  if (session)
    return (
      <div className="page">
        <QuizPage user={user} session={session} place="review" />
      </div>
    );

  if (param(search, "start") === "cards") {
    const { enrollments } = await homeState();
    const cards = await dueDeck(
      user,
      enrollments.map((e) => e.course),
    );
    return (
      <div className="page">
        <Flashcards
          title="Flashcards due"
          cards={cards}
          empty="No flashcards are due right now."
          sitting={SITTING}
          secondsPerCard={SECONDS_PER_CARD}
          back={back}
          countTime
        />
      </div>
    );
  }

  // Started together, so the page waits for one database trip. Only the main page uses the mistakes.
  const missed = mistakesIn(user, {});
  missed.catch(() => {});
  const [cards, starred] = await Promise.all([
    starredDeck(user),
    allStars("question").then((ids) => questions(user, ids)),
  ]);
  if (param(search, "start") === "starred-cards")
    return (
      <div className="page">
        <Flashcards
          title="Starred flashcards"
          cards={cards}
          empty="No starred flashcards."
          sitting={SITTING}
          secondsPerCard={SECONDS_PER_CARD}
          back={back}
          countTime
        />
      </div>
    );
  if (param(search, "start") === "starred" && starred.length)
    return (
      <div className="page">
        <StartCard
          title="Starred questions"
          questions={Math.min(STARRED, starred.length)}
          input={{ kind: "starred" }}
          back={{ href: "/review", label: "Back" }}
        />
      </div>
    );

  const [all, home, courses] = await Promise.all([missed, homeState(), getCourses(user.isAdmin)]);
  const unit = param(search, "unit");
  const course = param(search, "course");
  const mistakes = all.filter((m) => (unit ? m.unit.id === unit : course ? m.course.id === course : true));
  const filter: Record<string, string> = unit ? { unit } : course ? { course } : {};
  const count = Math.min(FIX, mistakes.length);

  if (param(search, "start") === "mistakes" && count)
    return (
      <div className="page">
        <StartCard
          title="Fix your mistakes"
          questions={count}
          input={{ kind: "mistakes", from: "review", ...filter }}
          back={{ href: "/review", label: "Back" }}
        />
      </div>
    );

  // Cards from a course the student took off their list don't count, or ones removed from the site since.
  const mine = new Set(home.enrollments.map((e) => e.course));
  const due = await Promise.all(
    home.cards
      .filter((c) => mine.has(c.course))
      .map(async ({ id }) => (await findUnit(id, user.isAdmin))?.unit.cards.some((c) => c.id === id)),
  );
  const dueCount = due.filter(Boolean).length;
  const groups = [...new Map(all.map((m) => [m.course.id, m.course])).values()].map((c) => ({
    id: c.id,
    title: c.shortTitle,
    units: c.units
      .filter((u) => all.some((m) => m.unit.id === u.id))
      .map((u) => ({ id: u.id, title: `Unit ${u.number}: ${u.title}` })),
  }));
  const query = new URLSearchParams({ start: "mistakes", ...filter });
  return (
    <div className="page">
      <h1 className="text-28">Review</h1>
      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div>
            <h2 className="text-20">Mistakes</h2>
            {all.length > 0 && (
              <p className="text-muted mt-1">{plural(mistakes.length, "question")} to fix</p>
            )}
          </div>
          {count > 0 && (
            <Link href={`/review?${query}`} className="btn btn-primary">
              Fix {count}
            </Link>
          )}
        </div>
        {all.length > 0 && (
          <div className="mt-4">
            <ReviewFilter value={unit ? `unit:${unit}` : course ? `course:${course}` : ""} groups={groups} />
          </div>
        )}
        {mistakes.length > 0 ? (
          <>
            <ul className="mt-4 divide-y border-y">
              {mistakes.slice(0, SHOWN).map((m) => (
                <li key={m.question.id} className="py-3">
                  <p>
                    <RichText value={m.question.prompt} />
                  </p>
                  <p className="text-13 text-muted mt-0.5">
                    {m.course.shortTitle}, {topicName(m.topic)}
                  </p>
                </li>
              ))}
            </ul>
            {mistakes.length > SHOWN && (
              <p className="text-muted mt-3">And {mistakes.length - SHOWN} more.</p>
            )}
          </>
        ) : (
          <div className="mt-4">
            <Empty
              action={
                all.length ? (
                  <Link href="/review" className="btn">
                    Show all mistakes
                  </Link>
                ) : (
                  <Link href="/courses" className="btn">
                    {courses.length ? "Pick a course to practice" : "See courses"}
                  </Link>
                )
              }
            >
              {all.length ? "No mistakes left here." : "No mistakes yet."}
            </Empty>
          </div>
        )}
      </section>
      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div>
            <h2 className="text-20">Starred</h2>
            <p className="text-muted mt-1">
              {cards.length + starred.length
                ? `${plural(cards.length, "flashcard")}, ${plural(starred.length, "question")}`
                : "Star a flashcard or question to find it here."}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 empty:hidden">
            {cards.length > 0 && (
              <Link href="/review?start=starred-cards" className="btn">
                Study cards
              </Link>
            )}
            {starred.length > 0 && (
              <Link href="/review?start=starred" className="btn">
                Practice questions
              </Link>
            )}
          </div>
        </div>
        {starred.length > 0 && (
          <ul className="mt-4 divide-y border-y">
            {starred.slice(0, SHOWN).map((m) => (
              <li key={m.question.id} className="py-3">
                <p>
                  <RichText value={m.question.prompt} />
                </p>
                <p className="text-13 text-muted mt-0.5">
                  {m.course.shortTitle}, {topicName(m.topic)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-20">Flashcards due</h2>
          <p className="text-muted mt-1">
            {dueCount ? `${plural(dueCount, "card")} across your courses` : "None right now"}
          </p>
        </div>
        {dueCount > 0 && (
          <Link href="/review?start=cards" className="btn">
            Study
          </Link>
        )}
      </section>
    </div>
  );
}
