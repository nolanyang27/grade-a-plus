"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, NOT_SAVED, type Failure } from "@/lib/action";
import { findUnit } from "@/lib/content";
import { pacificToday } from "@/lib/format";
import { CARD_COLUMNS, rateCard, type CardRow } from "@/lib/learning/cards";
import { rpc } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

const CARD_XP = 2;

const Rating = z.object({
  card: z.string().min(1).max(160),
  grade: z.number().int().min(1).max(4),
  reps: z.number().int().min(0),
});

/**
 * Schedules a card. `reps` is how many reviews the browser thinks the card has had. If it's behind, this rating was
 * already saved (a retry) or the card was reviewed on another device, so the saved schedule stands. `gone` means the
 * card was taken off the site, so the browser skips it.
 */
export async function rateFlashcard(
  input: z.input<typeof Rating>,
): Promise<(Failure & { gone?: true }) | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = Rating.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { card, grade, reps } = parsed.data;
  const found = await findUnit(card, user.isAdmin);
  if (!found?.unit.cards.some((c) => c.id === card))
    return { error: "That card isn't on the site anymore.", gone: true };

  const table = () => supabase.from("card_state");
  const supabase = await userClient();
  const current = await table()
    .select(CARD_COLUMNS)
    .eq("user_id", user.id)
    .eq("card_id", card)
    .maybeSingle<CardRow>();
  if (current.error) return { error: NOT_SAVED };
  if ((current.data?.reps ?? 0) !== reps) return { ok: true };

  const next = await rateCard(current.data, grade);
  if (current.data) {
    const { data, error } = await table()
      .update(next)
      .eq("user_id", user.id)
      .eq("card_id", card)
      .eq("reps", reps)
      .select("card_id");
    if (error) return { error: NOT_SAVED };
    if (!data.length) return { ok: true };
  } else {
    const ids = { user_id: user.id, card_id: card, unit_id: found.unit.id, course_id: found.course.id };
    const { error } = await table().insert({ ...ids, ...next });
    if (error) return error.code === "23505" ? { ok: true } : { error: NOT_SAVED };
  }
  // Once a day for each card, so rating the same one over and over doesn't add up.
  const last = current.data?.last_review;
  const firstToday = !last || pacificToday(new Date(last)) !== pacificToday(new Date());
  await Promise.all([
    rpc("count_card_review", { p_user: user.id }),
    firstToday &&
      rpc("award_xp", {
        p_user: user.id,
        p_amount: CARD_XP,
        p_reason: "flashcard",
        p_ref: card,
        p_course: found.course.id,
      }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}
