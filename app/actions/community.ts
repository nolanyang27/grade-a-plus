"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, type Failure } from "@/lib/action";
import type { User } from "@/lib/auth";
import { KINDS, REASONS, type Kind, type Reason } from "@/lib/community/limits";
import { checkBody, explain } from "@/lib/community/rules";
import { normalize } from "@/lib/community/text";
import { findUnit } from "@/lib/content";
import { rpc } from "@/lib/supabase/admin";

type Result = Failure | { ok: true };
const Id = z.int().positive();
// Longer than a comment can be, so trimming and tidying happen before the real 500-character check.
const Body = z.string().max(4000);

/** Runs one database function, then shows the page's new state. Codes become sentences; nothing else is sent back. */
async function save(
  user: User,
  name: string,
  args: Record<string, unknown>,
  isReply = false,
): Promise<Result> {
  const { error } = await rpc<{ error?: string }>(name, { p_user: user.id, ...args });
  if (error && error !== "not_found")
    return { error: explain(error, { isReply, mutedUntil: user.mutedUntil }) };
  refresh();
  return error ? { error: explain(error) } : { ok: true };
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
    parent !== null,
  );
}

export async function editComment(id: number, body: string): Promise<Result> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z.object({ id: Id, body: Body }).safeParse({ id, body });
  if (!parsed.success) return { error: BAD_INPUT };
  const text = checkBody(parsed.data.body);
  if ("error" in text) return text;
  return save(user, "edit_comment", { p_comment: parsed.data.id, p_body: text.body });
}

export async function deleteComment(id: number): Promise<Result> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = Id.safeParse(id);
  return parsed.success ? save(user, "delete_comment", { p_comment: parsed.data }) : { error: BAD_INPUT };
}

export async function voteHelpful(id: number, on: boolean): Promise<Result> {
  const user = await actor("vote");
  if ("error" in user) return user;
  const parsed = z.object({ id: Id, on: z.boolean() }).safeParse({ id, on });
  if (!parsed.success) return { error: BAD_INPUT };
  return save(user, "toggle_vote", { p_comment: parsed.data.id, p_on: parsed.data.on });
}

const CommentReport = z.object({
  id: Id,
  reason: z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]),
  note: z.string().max(300),
});

/** The note goes only to admins, so it isn't filtered. */
export async function reportComment(input: z.input<typeof CommentReport>): Promise<Result> {
  const user = await actor("report");
  if ("error" in user) return user;
  const parsed = CommentReport.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { id, reason, note } = parsed.data;
  return save(user, "report_comment", { p_comment: id, p_reason: reason, p_note: normalize(note) });
}
