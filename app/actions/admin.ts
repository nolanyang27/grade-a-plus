"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, NOT_SAVED, type Failure } from "@/lib/action";
import { openId, sealId } from "@/lib/admin/ref";
import { HANDLED, staleReason, type CommentAction, type Seen } from "@/lib/admin/stale";
import { requireAdmin, type User } from "@/lib/auth";
import { nicknameProblem, normalize } from "@/lib/community/text";
import { getCourses } from "@/lib/content";
import { temporaryPassword } from "@/lib/password";
import type { ClassStatus } from "@/lib/requests";
import { adminClient, rpc } from "@/lib/supabase/admin";

type Result = Failure | { ok: true };

/** First line of every action here. Anyone who isn't an admin gets a 404, as if the action didn't exist. */
async function adminActor(): Promise<User | Failure> {
  await requireAdmin();
  return actor();
}

/** The database functions below check the role again and write the moderation log in the same transaction. */
async function save(name: string, args: Record<string, unknown>): Promise<Result> {
  try {
    const result = await rpc<{ error?: string } | null>(name, args);
    if (result?.error) return { error: HANDLED };
  } catch {
    return { error: NOT_SAVED };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const Id = z.number().int().positive();
const text = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform(normalize)
    .pipe(z.string().max(max, `Keep it under ${max} characters.`));
const read = (form: unknown, name: string) => (form instanceof FormData ? form.get(name) : null);

function note(form: unknown, max: number, missing: string): { text: string } | Failure {
  const parsed = text(max).safeParse(read(form, "note"));
  if (!parsed.success) return { error: BAD_INPUT };
  return parsed.data ? { text: parsed.data } : { error: missing };
}

export async function resolveReport(
  report: number,
  resolution: "fixed" | "not_a_mistake",
  form: FormData,
): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const input = z.tuple([Id, z.enum(["fixed", "not_a_mistake"])]).safeParse([report, resolution]);
  if (!input.success) return { error: BAD_INPUT };
  const reply = note(form, 500, "Write a short note first.");
  if ("error" in reply) return reply;
  const { data, error } = await adminClient().from("reports").select("status").eq("id", report).maybeSingle();
  if (error) return { error: NOT_SAVED };
  if (!data) return { error: "This report is gone. Its author may have deleted it. Reload the page." };
  if (data.status !== "open") return { error: HANDLED };
  return save("admin_resolve_report", {
    p_admin: me.id,
    p_report: input.data[0],
    p_resolution: input.data[1],
    p_note: reply.text,
  });
}

export async function moderateComment(
  comment: number,
  action: CommentAction,
  seen: Seen,
  form: FormData,
): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const input = z
    .tuple([
      Id,
      z.enum(["hide", "unhide", "dismiss", "delete"]),
      z.object({ status: z.enum(["visible", "hidden", "deleted"]), reported: z.boolean() }),
    ])
    .safeParse([comment, action, seen]);
  const why = text(300).safeParse(read(form, "note") ?? "");
  if (!input.success || !why.success) return { error: BAD_INPUT };
  const { data, error } = await adminClient()
    .from("comments")
    .select("status, comment_reports(status)")
    .eq("id", input.data[0])
    .maybeSingle();
  if (error) return { error: NOT_SAVED };
  const stale = staleReason(
    input.data[1],
    input.data[2],
    data && { status: data.status, reported: data.comment_reports.some((r) => r.status === "open") },
  );
  if (stale) return { error: stale };
  return save("admin_comment", {
    p_admin: me.id,
    p_comment: input.data[0],
    p_action: input.data[1],
    p_note: why.data || null,
  });
}

export async function mute(ref: string, form: FormData): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const student = openId(ref);
  const days = z.enum(["1", "7", "permanent"]).safeParse(read(form, "days"));
  if (!student || !days.success) return { error: BAD_INPUT };
  const why = note(form, 300, "Say why first.");
  if ("error" in why) return why;
  return save("admin_mute", {
    p_admin: me.id,
    p_user: student,
    p_days: days.data === "permanent" ? null : Number(days.data),
    p_note: why.text,
  });
}

export async function unmute(ref: string): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const student = openId(ref);
  if (!student) return { error: BAD_INPUT };
  return save("admin_mute", { p_admin: me.id, p_user: student, p_days: 0, p_note: null });
}

export async function rename(ref: string, form: FormData): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const student = openId(ref);
  const nickname = z.string().max(100).safeParse(read(form, "nickname"));
  if (!student || !nickname.success) return { error: BAD_INPUT };
  const problem = nicknameProblem(nickname.data);
  if (problem) return { error: problem };
  return save("admin_rename", { p_admin: me.id, p_user: student, p_nickname: normalize(nickname.data) });
}

export async function resetXp(ref: string, form: FormData): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const student = openId(ref);
  if (!student) return { error: BAD_INPUT };
  const why = note(form, 300, "Say why first.");
  if ("error" in why) return why;
  return save("admin_reset_xp", { p_admin: me.id, p_user: student, p_note: why.text });
}

/**
 * For a student who forgot their password, or whose email someone else signed up with. The password is in this answer
 * and nowhere else. The database refuses when the account is an admin's, signs the student out, and logs it.
 */
export async function setTemporaryPassword(ref: string): Promise<Failure | { password: string }> {
  const me = await adminActor();
  if ("error" in me) return me;
  const student = openId(ref);
  if (!student) return { error: BAD_INPUT };
  const reset = await save("admin_reset_password", { p_admin: me.id, p_user: student });
  if ("error" in reset) return reset;
  const password = temporaryPassword();
  const { error } = await adminClient().auth.admin.updateUserById(student, { password });
  return error ? { error: "That didn't finish, and they're signed out. Try again." } : { password };
}

const oneLine = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ") : value);
export async function announce(form: FormData): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const title = text(80).safeParse(oneLine(read(form, "title")));
  const body = text(200).safeParse(oneLine(read(form, "body")));
  if (!title.success || !body.success) return { error: BAD_INPUT };
  if (!title.data) return { error: "Write a title first." };
  return save("admin_announce", { p_admin: me.id, p_title: title.data, p_body: body.data });
}

export async function clearAnnouncement(): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  return save("admin_announce", { p_admin: me.id, p_title: null, p_body: null });
}

export async function readFeedback(id: number): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const input = Id.safeParse(id);
  if (!input.success) return { error: BAD_INPUT };
  return save("admin_read_feedback", { p_admin: me.id, p_id: input.data });
}

export async function setClassRequest(id: number, status: ClassStatus): Promise<Result> {
  const me = await adminActor();
  if ("error" in me) return me;
  const input = z.tuple([Id, z.enum(["open", "planned", "added", "declined"])]).safeParse([id, status]);
  if (!input.success) return { error: BAD_INPUT };
  return save("admin_class_request", { p_admin: me.id, p_request: input.data[0], p_status: input.data[1] });
}

export type StudentRow = {
  ref: string;
  nickname: string;
  isAdmin: boolean;
  visible: boolean;
  mutedUntil: string | null;
  joined: string;
  courses: string[];
  xp: number;
  seconds: number;
};
type Found = Omit<StudentRow, "ref" | "isAdmin"> & { id: string; role: string };

/** Nicknames and emails go in a request body, not the address, so they stay out of logs and analytics. */
export async function findStudents(query: string): Promise<Failure | { students: StudentRow[] }> {
  const me = await adminActor();
  if ("error" in me) return me;
  const name = text(100).safeParse(query);
  if (!name.success) return { error: BAD_INPUT };
  if (!name.data) return { error: "Type part of a nickname, or a whole school email." };
  try {
    const [found, courses] = await Promise.all([
      rpc<Found[]>("admin_students", { p_admin: me.id, p_query: name.data }),
      getCourses(true),
    ]);
    return {
      students: found.map(({ id, role, ...s }) => ({
        ...s,
        ref: sealId(id),
        isAdmin: role === "admin",
        courses: s.courses.map((c) => courses.find((x) => x.id === c)?.shortTitle ?? c),
      })),
    };
  } catch {
    return { error: "That didn't load. Try again." };
  }
}
