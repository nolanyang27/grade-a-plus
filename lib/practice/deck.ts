import "server-only";
import { cache } from "react";
import { topicName } from "@/lib/format";
import type { User } from "@/lib/auth";
import { findUnit } from "@/lib/content";
import type { Card, Unit } from "@/lib/content/types";
import { CARD_COLUMNS, nextReviews, SITTING, sortDeck, type CardRow } from "@/lib/learning/cards";
import { allStars, starsIn } from "@/lib/stars";
import { userClient } from "@/lib/supabase/server";

/** A card with what the session needs to show and save it. */
export type StudyCard = Pick<Card, "id" | "front" | "back" | "topicId" | "mustKnow" | "isTerm"> & {
  unit: string;
  topic: string;
  reps: number;
  starred: boolean;
  /** Not due yet. It's in the deck only because it's starred. */
  later: boolean;
  /** When each button brings the card back: Again, Hard, Good, Easy. */
  next: string[];
};
type Saved = CardRow & { card_id: string };

async function study(
  card: Card,
  unit: Unit,
  row: CardRow | null,
  starred: boolean,
  now: Date,
): Promise<StudyCard> {
  const { id, front, back, topicId, mustKnow, isTerm } = card;
  const topic = unit.topics.find((t) => t.id === topicId);
  return {
    ...{ id, front, back, topicId, mustKnow, isTerm },
    unit: unit.id,
    topic: topic ? topicName(topic) : "",
    reps: row?.reps ?? 0,
    starred,
    later: !!row && Date.parse(row.due) > now.getTime(),
    next: await nextReviews(row, now),
  };
}

/** What the student has saved about a unit's cards. Cached for the length of a request. */
export const unitCards = cache(async (unitId: string) => {
  const supabase = await userClient();
  const [{ data, error }, starredIds] = await Promise.all([
    supabase.from("card_state").select(`card_id, ${CARD_COLUMNS}`).eq("unit_id", unitId).returns<Saved[]>(),
    allStars("card", unitId),
  ]);
  if (error) throw new Error(`cards: ${error.code}`);
  return { data, starredIds };
});

/** Every card in a unit that can be studied now: due ones first, then new ones, then starred ones not due yet. */
export async function unitDeck(unit: Unit) {
  const { data, starredIds } = await unitCards(unit.id);
  const now = new Date();
  const rows = new Map(data.map((r) => [r.card_id, r]));
  const deck = sortDeck(unit.cards, Object.fromEntries(data.map((r) => [r.card_id, r.due])), now.getTime());
  const starred = new Set(starredIds);
  const ready = [...deck.due, ...deck.fresh];
  const later = unit.cards.filter((c) => starred.has(c.id) && !ready.includes(c));
  const cards = [...ready, ...later].map((c) =>
    study(c, unit, rows.get(c.id) ?? null, starred.has(c.id), now),
  );
  return { cards: await Promise.all(cards), nextDue: deck.nextDue };
}

/** Due cards from the student's own courses, most overdue first, then grouped by unit so each sitting stays on one subject. */
export async function dueDeck(user: User, courses: string[]): Promise<StudyCard[]> {
  const now = new Date();
  const supabase = await userClient();
  const { data, error } = await supabase
    .from("card_state")
    .select(`card_id, ${CARD_COLUMNS}`)
    .in("course_id", courses)
    .lte("due", now.toISOString())
    .order("due")
    .returns<Saved[]>();
  if (error) throw new Error(`cards: ${error.code}`);
  const picked: { card: Card; unit: Unit; row: Saved }[] = [];
  for (const row of data) {
    if (picked.length === SITTING) break;
    const unit = (await findUnit(row.card_id, user.isAdmin))?.unit;
    const card = unit?.cards.find((c) => c.id === row.card_id);
    if (unit && card) picked.push({ card, unit, row });
  }
  const starred = await starsIn(
    "card",
    picked.map(({ card }) => card.id),
  );
  const cards = await Promise.all(
    picked.map(({ card, unit, row }) => study(card, unit, row, starred.has(card.id), now)),
  );
  return cards.sort((a, b) => a.unit.localeCompare(b.unit));
}

/** Every card they've starred, due or not, newest star first. */
export async function starredDeck(user: User): Promise<StudyCard[]> {
  const ids = await allStars("card");
  const now = new Date();
  const found = (
    await Promise.all(
      ids.map(async (id) => {
        const unit = (await findUnit(id, user.isAdmin))?.unit;
        const card = unit?.cards.find((c) => c.id === id);
        return unit && card ? { unit, card } : null;
      }),
    )
  ).filter((f) => f !== null);
  if (!found.length) return [];
  const { data, error } = await (
    await userClient()
  )
    .from("card_state")
    .select(`card_id, ${CARD_COLUMNS}`)
    .in("unit_id", [...new Set(found.map((f) => f.unit.id))])
    .returns<Saved[]>();
  if (error) throw new Error(`cards: ${error.code}`);
  const rows = new Map(data.map((r) => [r.card_id, r]));
  return Promise.all(found.map(({ card, unit }) => study(card, unit, rows.get(card.id) ?? null, true, now)));
}
