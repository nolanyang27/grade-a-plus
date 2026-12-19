"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, type Failure } from "@/lib/action";
import type { User } from "@/lib/auth";
import { KINDS, MAX_NOTE, REASONS, type Kind, type Reason } from "@/lib/community/limits";
import { checkBody, explain } from "@/lib/community/rules";
import { needsSupport } from "@/lib/community/harm";
import { normalize } from "@/lib/community/text";
import { findUnit } from "@/lib/content";
import { adminClient, rpc } from "@/lib/supabase/admin";

type Result = Failure | { ok: true };
const Id = z.int().positive();
// Longer than a comment can be, so trimming and tidying happen before the real 500-character check.
const Body = z.string().max(4000);

/**
 * Shows the page's new state. `refresh()` isn't enough: a student who came from another tab has a saved copy of this
 * page, and Next would keep showing that copy, without the comment they just posted.
 */
const update = () => revalidatePath("/", "layout");

/** Runs one database function, then shows the page's new state. Codes become sentences; nothing else is sent back. */
async function save(
  user: User,
  name: string,
  args: Record<string, unknown>,
  { isReply = false, show = true } = {},
): Promise<Result> {
  const { error } = await rpc<{ error?: string }>(name, { p_user: user.id, ...args });
  if (error && error !== "not_found")
    return { error: explain(error, { isReply, mutedUntil: user.mutedUntil }) };
  if (show) update();
  return error ? { error: explain(error) } : { ok: true };
}

/** Runs one database function on one comment. Like posting, it works only while the comment's unit is live. */
async function change(
  user: User,
  name: string,
  id: number,
  args: Record<string, unknown> = {},
  show = true,
): Promise<Result> {
  const { data, error } = await adminClient().from("comments").select("unit_id").eq("id", id).maybeSingle();
  if (error) throw new Error(`comments: ${error.code} ${error.message}`);
  if (data && (await findUnit(data.unit_id, user.isAdmin)))
    return save(user, name, { p_comment: id, ...args }, { show });
  update();
  return { error: explain("not_found") };
}

const NewComment = z.object({
  unit: z.string().max(120),
  topic: z.string().max(200).nullable(),
  parent: Id.nullable(),
  kind: z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]),
  body: Body,
});

export async function postComment(input: z.input<typeof NewComment>): Promise<Result> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = NewComment.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { unit: unitId, topic, parent, kind } = parsed.data;
  const found = await findUnit(unitId, user.isAdmin);
  if (
    !found ||
    found.unit.id !== unitId ||
    (topic !== null && !found.unit.topics.some((t) => t.id === topic))
  )
    return { error: BAD_INPUT };
  const text = checkBody(parsed.data.body);
  if ("error" in text) return text;
  return save(
    user,
    "create_comment",
    {
      p_course: found.course.id,
      p_unit: unitId,
      p_topic: topic,
      p_parent: parent,
      p_kind: kind,
      p_body: text.body,
    },
    { isReply: parent !== null },
  );
}

export async function editComment(id: number, body: string): Promise<Result> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z.object({ id: Id, body: Body }).safeParse({ id, body });
  if (!parsed.success) return { error: BAD_INPUT };
  const text = checkBody(parsed.data.body);
  if ("error" in text) return text;
  return change(user, "edit_comment", parsed.data.id, { p_body: text.body });
}

export async function deleteComment(id: number): Promise<Result> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = Id.safeParse(id);
  return parsed.success ? change(user, "delete_comment", parsed.data) : { error: BAD_INPUT };
}

export async function voteHelpful(id: number, on: boolean): Promise<Result> {
  const user = await actor("vote");
  if ("error" in user) return user;
  const parsed = z.object({ id: Id, on: z.boolean() }).safeParse({ id, on });
  if (!parsed.success) return { error: BAD_INPUT };
  return change(user, "toggle_vote", parsed.data.id, { p_on: parsed.data.on });
}

const CommentReport = z.object({
  id: Id,
  reason: z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]),
  note: z.string().max(MAX_NOTE),
});

/**
 * The note goes only to admins, so it isn't filtered. If it sounds like the student needs help, the form answers with
 * the support panel, and the page waits to update: a third report hides the comment, and the panel would go with it.
 */
export async function reportComment(input: z.input<typeof CommentReport>): Promise<Result> {
  const user = await actor("report");
  if ("error" in user) return user;
  const parsed = CommentReport.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { id, reason, note } = parsed.data;
  const args = { p_reason: reason, p_note: normalize(note) };
  return change(user, "report_comment", id, args, !needsSupport(note));
}
