import "server-only";
import { topicName } from "@/lib/format";
import type { User } from "@/lib/auth";
import { findUnit } from "@/lib/content";
import type { Card, Unit } from "@/lib/content/types";
import { CARD_COLUMNS, nextReviews, SITTING, sortDeck, type CardRow } from "@/lib/learning/cards";
import { userClient } from "@/lib/supabase/server";

/** A card with what the session needs to show and save it. */
export type StudyCard = Pick<Card, "id" | "front" | "back" | "topicId" | "mustKnow" | "isTerm"> & {
  unit: string;
  topic: string;
  reps: number;
  /** When each button brings the card back: Again, Hard, Good, Easy. */
  next: string[];
};
type Saved = CardRow & { card_id: string };

async function study(card: Card, unit: Unit, row: CardRow | null, now: Date): Promise<StudyCard> {
  const { id, front, back, topicId, mustKnow, isTerm } = card;
  const topic = unit.topics.find((t) => t.id === topicId);
  return {
    ...{ id, front, back, topicId, mustKnow, isTerm },
    unit: unit.id,
    topic: topic ? topicName(topic) : "",
    reps: row?.reps ?? 0,
    next: await nextReviews(row, now),
  };
}

/** Every card in a unit that can be studied now: due ones first, then new ones. */
export async function unitDeck(unit: Unit) {
  const { data, error } = await (
    await userClient()
  )
    .from("card_state")
    .select(`card_id, ${CARD_COLUMNS}`)
    .eq("unit_id", unit.id)
    .returns<Saved[]>();
  if (error) throw new Error(`cards: ${error.code}`);
  const now = new Date();
  const rows = new Map(data.map((r) => [r.card_id, r]));
  const deck = sortDeck(unit.cards, Object.fromEntries(data.map((r) => [r.card_id, r.due])), now.getTime());
  const cards = [...deck.due, ...deck.fresh].map((c) => study(c, unit, rows.get(c.id) ?? null, now));
  return { cards: await Promise.all(cards), nextDue: deck.nextDue };
}

/** Due cards from the student's own courses, most overdue first, then grouped by unit so each sitting stays on one subject. */
export async function dueDeck(user: User, courses: string[]): Promise<StudyCard[]> {
  const now = new Date();
  const { data, error } = await (
    await userClient()
  )
    .from("card_state")
    .select(`card_id, ${CARD_COLUMNS}`)
    .in("course_id", courses)
    .lte("due", now.toISOString())
    .order("due")
    .returns<Saved[]>();
  if (error) throw new Error(`cards: ${error.code}`);
  const cards: StudyCard[] = [];
  for (const row of data) {
    if (cards.length === SITTING) break;
    const unit = (await findUnit(row.card_id, user.isAdmin))?.unit;
    const card = unit?.cards.find((c) => c.id === row.card_id);
    if (unit && card) cards.push(await study(card, unit, row, now));
  }
  return cards.sort((a, b) => a.unit.localeCompare(b.unit));
}
