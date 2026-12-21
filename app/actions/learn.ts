"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, NOT_SAVED, type Failure } from "@/lib/action";
import { normalize } from "@/lib/community/text";
import { findQuestion, findSchoolQuestion, findTopic, findUnit } from "@/lib/content";
import { whyNotSent } from "@/lib/requests";
import { rpc } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

export async function markReviewed(topicId: string, on: boolean): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  if (typeof topicId !== "string" || !(await findTopic(topicId, user.isAdmin))) return { error: BAD_INPUT };
  const table = (await userClient()).from("topic_reviewed");
  const { error } = on
    ? await table.upsert({ user_id: user.id, topic_id: topicId, reviewed_at: new Date().toISOString() })
    : await table.delete().eq("user_id", user.id).eq("topic_id", topicId);
  if (error) return { error: NOT_SAVED };
  revalidatePath("/", "layout");
  return { ok: true };
}

const Report = z.object({
  target: z.string().max(200),
  kind: z.enum(["wrong", "typo", "confusing", "broken", "other"]),
  message: z.string().max(500),
});

/** "Report a mistake" on a topic, question, or unit. */
export async function reportMistake(input: z.input<typeof Report>): Promise<Failure | { ok: true }> {
  const user = await actor("report");
  if ("error" in user) return user;
  const parsed = Report.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { target, kind, message } = parsed.data;
  const known =
    (await findTopic(target, user.isAdmin)) ??
    (await findQuestion(target, user.isAdmin)) ??
    (await findSchoolQuestion(target, user.isAdmin)) ??
    (target.split(".").length === 2 && (await findUnit(target, user.isAdmin)));
  if (!known) return { error: BAD_INPUT };
  const { error } = await rpc<{ error?: string }>("send_report", {
    p_user: user.id,
    p_target: target,
    p_kind: kind,
    p_message: normalize(message),
  });
  return error ? { error: whyNotSent(error, "You already reported that. We'll check it.") } : { ok: true };
}
