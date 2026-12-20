import "server-only";
import { userClient } from "@/lib/supabase/server";

export type StarKind = "card" | "question";

/** Which of these the student has starred. */
export async function starsIn(kind: StarKind, items: string[]): Promise<Set<string>> {
  if (!items.length) return new Set();
  const { data, error } = await (
    await userClient()
  )
    .from("stars")
    .select("item_id")
    .eq("kind", kind)
    .in("item_id", items);
  if (error) throw new Error(`stars: ${error.code}`);
  return new Set(data.map((s) => s.item_id as string));
}

/** Everything of one kind they've starred, newest first. */
export async function allStars(kind: StarKind, unit?: string): Promise<string[]> {
  let query = (await userClient()).from("stars").select("item_id").eq("kind", kind);
  if (unit) query = query.eq("unit_id", unit);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw new Error(`stars: ${error.code}`);
  return data.map((s) => s.item_id as string);
}
