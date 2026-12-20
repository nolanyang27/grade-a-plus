"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, type Failure } from "@/lib/action";
import { findQuestion, findUnit } from "@/lib/content";
import { rpc } from "@/lib/supabase/admin";

const Star = z.object({
  kind: z.enum(["card", "question"]),
  id: z.string().min(1).max(160),
  on: z.boolean(),
});

/** `on` is what the star should be, so a retry can't flip it back. */
export async function setStar(input: z.input<typeof Star>): Promise<Failure | { ok: true }> {
  const user = await actor("star");
  if ("error" in user) return user;
  const parsed = Star.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { kind, id, on } = parsed.data;
  const found = kind === "card" ? await findUnit(id, user.isAdmin) : await findQuestion(id, user.isAdmin);
  // Taking a star off always works, even when the item has left the site.
  if (on && (!found || (kind === "card" && !found.unit.cards.some((c) => c.id === id))))
    return { error: "That isn't on the site anymore." };
  const [course = "", unit = ""] = id.split(".");
  const saved = await rpc<boolean>("set_star", {
    p_user: user.id,
    p_kind: kind,
    p_item: id,
    p_unit: found?.unit.id ?? `${course}.${unit}`,
    p_course: found?.course.id ?? course,
    p_on: on,
  });
  if (!saved) return { error: "You've starred 500 things. Take a star off one first." };
  revalidatePath("/", "layout");
  return { ok: true };
}
