import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Flashcards } from "@/components/practice/flashcards";
import { requireUser } from "@/lib/auth";
import { getUnit, unitIdOf } from "@/lib/content";
import { SECONDS_PER_CARD, SITTING } from "@/lib/learning/cards";
import { unitCards, unitDeck } from "@/lib/practice/deck";
import { early } from "@/lib/state";
import { topicName } from "@/lib/format";

type Props = PageProps<"/c/[course]/[unit]/practice/flashcards">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return {
    title: found ? `Flashcards · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Flashcards",
  };
}

export default async function FlashcardsPage({ params }: Props) {
  const { course, unit: slug } = await params;
  await early(() => unitCards(unitIdOf(course, slug)));
  const user = await requireUser();
  const found = await getUnit(course, slug, user.isAdmin);
  if (!found) notFound();
  const { unit } = found;
  const { cards, nextDue } = await unitDeck(unit);
  const back = { href: `/c/${course}/${slug}/practice`, label: "Back to practice" };
  const used = new Set(cards.map((c) => c.topicId));
  return (
    <div className="page">
      <Flashcards
        title="Flashcards"
        cards={cards}
        empty={
          nextDue
            ? `Nothing is due right now. The next card is due in ${nextDue}.`
            : "No flashcards for this unit yet."
        }
        topics={unit.topics.filter((t) => used.has(t.id)).map((t) => ({ id: t.id, label: topicName(t) }))}
        sitting={SITTING}
        secondsPerCard={SECONDS_PER_CARD}
        back={back}
        countTime={false}
      />
    </div>
  );
}
