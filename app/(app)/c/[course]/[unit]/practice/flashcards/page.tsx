import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Flashcards, NothingDue } from "@/components/practice/flashcards";
import { requireUser } from "@/lib/auth";
import { getUnit } from "@/lib/content";
import { SECONDS_PER_CARD, SITTING } from "@/lib/learning/cards";
import { unitDeck } from "@/lib/practice/deck";

type Props = PageProps<"/c/[course]/[unit]/practice/flashcards">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return {
    title: found ? `Flashcards · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Flashcards",
  };
}

export default async function FlashcardsPage({ params }: Props) {
  const [user, { course, unit: slug }] = await Promise.all([requireUser(), params]);
  const found = await getUnit(course, slug, user.isAdmin);
  if (!found) notFound();
  const { unit } = found;
  const { cards, nextDue } = await unitDeck(unit);
  const back = { href: `/c/${course}/${slug}/practice`, label: "Back to practice" };
  const used = new Set(cards.map((c) => c.topicId));
  return (
    <div className="page">
      {cards.length ? (
        <Flashcards
          title="Flashcards"
          cards={cards}
          topics={unit.topics
            .filter((t) => used.has(t.id))
            .map((t) => ({ id: t.id, label: `${t.number} ${t.title}` }))}
          sitting={SITTING}
          secondsPerCard={SECONDS_PER_CARD}
          back={back}
          countTime={false}
        />
      ) : (
        <>
          <h1 className="sr-only">Flashcards</h1>
          <NothingDue back={back}>
            {nextDue
              ? `Nothing is due right now. The next card is due in ${nextDue}.`
              : "No flashcards for this unit yet."}
          </NothingDue>
        </>
      )}
    </div>
  );
}
