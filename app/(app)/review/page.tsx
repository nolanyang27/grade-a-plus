import type { Metadata } from "next";
import Link from "next/link";
import { RichText } from "@/components/learn/prose";
import { Flashcards, NothingDue } from "@/components/practice/flashcards";
import { QuizPage } from "@/components/practice/quiz-page";
import { ReviewFilter } from "@/components/practice/review-filter";
import { StartCard } from "@/components/practice/start-card";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { findUnit } from "@/lib/content";
import { plural } from "@/lib/format";
import { SECONDS_PER_CARD, SITTING } from "@/lib/learning/cards";
import { FIX } from "@/lib/practice/choose";
import { dueDeck } from "@/lib/practice/deck";
import { minutesFor } from "@/lib/practice/outcome";
import { param } from "@/lib/practice/params";
import { mistakesIn } from "@/lib/practice/session";
import { homeState } from "@/lib/state";

export const metadata: Metadata = { title: "Review" };
const SHOWN = 20;
const back = { href: "/review", label: "Back to review" };

export default async function Review({ searchParams }: PageProps<"/review">) {
  const [user, search] = await Promise.all([requireUser(), searchParams]);
  const session = param(search, "session");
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
        {cards.length ? (
          <Flashcards
            title="Flashcards due"
            cards={cards}
            sitting={SITTING}
            secondsPerCard={SECONDS_PER_CARD}
            back={back}
            countTime
          />
        ) : (
          <>
            <h1 className="sr-only">Flashcards due</h1>
            <NothingDue back={back}>No flashcards are due right now.</NothingDue>
          </>
        )}
      </div>
    );
  }

  const [all, home] = await Promise.all([mistakesIn(user, {}), homeState()]);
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
          minutes={minutesFor("mistakes", count)}
          effect="Questions you missed. Get one right and it leaves your review list. Your topic levels don't change."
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
                    {m.course.shortTitle}, {m.topic.number} {m.topic.title}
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
                    Pick a course to practice
                  </Link>
                )
              }
            >
              {all.length
                ? "No mistakes left here."
                : "No mistakes yet. Questions you miss will show up here."}
            </Empty>
          </div>
        )}
      </section>
      <section className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-20">Flashcards due</h2>
          <p className="text-muted mt-1">
            {dueCount
              ? `${plural(dueCount, "card")} across your courses`
              : "None right now. Cards from your courses come back here when it's time."}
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
