import "server-only";
import { topicName } from "@/lib/format";
import { findQuestion, findSchoolQuestion, findTopic, findUnit } from "@/lib/content";
import type { ClassStatus } from "@/lib/requests";
import { adminClient, rpc } from "@/lib/supabase/admin";
import { parseTarget } from "./log";
import { buildQueue, type CommentReportRow, type MistakeRow, type QueueComment } from "./queue";

// These reads skip row-level security. Every page that uses them calls requireAdmin() first.

const LIMIT = 100;
const COMMENT =
  "id, body, kind, status, unit_id, topic_id, parent_id, created_at, author:profiles!comments_user_id_fkey(id, nickname, muted_until)";

async function rows<T>(
  query: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(`admin: ${error.message}`);
  return data as T[];
}

export async function loadQueue() {
  const db = adminClient();
  const [mistakes, reports, hidden] = await Promise.all([
    rows<MistakeRow>(
      db
        .from("reports")
        .select(
          `id, target_id, kind, message, created_at, reporter:profiles!reports_user_id_fkey(nickname), comment:comments!reports_comment_id_fkey(${COMMENT})`,
        )
        .eq("status", "open")
        .order("created_at")
        .limit(LIMIT),
    ),
    rows<CommentReportRow>(
      db
        .from("comment_reports")
        .select(`reason, note, created_at, comment:comments!inner(${COMMENT})`)
        .eq("status", "open")
        .order("created_at")
        .limit(LIMIT),
    ),
    rows<QueueComment>(
      db
        .from("comments")
        .select(COMMENT)
        .eq("status", "hidden")
        .order("id", { ascending: false })
        .limit(LIMIT),
    ),
  ]);
  await addParents([
    ...mistakes.flatMap((m) => m.comment ?? []),
    ...reports.map((r) => r.comment),
    ...hidden,
  ]);
  const items = buildQueue(mistakes, reports);
  const waiting = new Set(items.map((i) => i.comment?.id));
  return {
    items,
    hidden: hidden.filter((c) => !waiting.has(c.id)),
    more: mistakes.length === LIMIT || reports.length === LIMIT,
  };
}

async function addParents(comments: QueueComment[]) {
  const ids = [...new Set(comments.flatMap((c) => c.parent_id ?? []))];
  if (!ids.length) return;
  const parents = await rows<NonNullable<QueueComment["parent"]>>(
    adminClient()
      .from("comments")
      .select("id, body, status, author:profiles!comments_user_id_fkey(nickname)")
      .in("id", ids),
  );
  for (const c of comments) c.parent = parents.find((p) => p.id === c.parent_id);
}

export type OpenReport = Omit<MistakeRow, "target_id" | "comment">;
/** What's still waiting in the queue about one question. */
export function loadReportsOn(target: string) {
  return rows<OpenReport>(
    adminClient()
      .from("reports")
      .select("id, kind, message, created_at, reporter:profiles!reports_user_id_fkey(nickname)")
      .eq("target_id", target)
      .eq("status", "open")
      .order("created_at")
      .limit(LIMIT),
  );
}

export type FeedbackRow = {
  id: number;
  message: string;
  page: string | null;
  created_at: string;
  author: { nickname: string } | null;
};
export function loadFeedback(status: "new" | "read") {
  return rows<FeedbackRow>(
    adminClient()
      .from("feedback")
      .select("id, message, page, created_at, author:profiles!feedback_user_id_fkey(nickname)")
      .eq("status", status)
      .order("created_at", { ascending: status === "new" })
      .limit(LIMIT),
  );
}

export type ClassRequestRow = {
  id: number;
  status: ClassStatus;
  votes: number;
  since: string;
  name: string;
  firstBy: string;
  notes: { text: string; by: string }[];
};
/** The most wanted first. */
export const loadClassRequests = (adminId: string) =>
  rpc<ClassRequestRow[]>("admin_class_requests", { p_admin: adminId });

export async function loadAnnouncement() {
  const [current] = await rows<{ title: string; body: string; created_at: string }>(
    adminClient().from("announcements").select("title, body, created_at").eq("active", true).limit(1),
  );
  return current ?? null;
}

export type Place = { label: string; href: string | null };

/** The page for a content id: a topic, a question, or a unit. */
export async function placeOf(id: string): Promise<Place> {
  const question = await findQuestion(id, true);
  if (question)
    return {
      label: `Question ${id.split(".").at(-1)} in ${topicName(question.topic)}`,
      href: `/admin/questions/${id}`,
    };
  const school = await findSchoolQuestion(id, true);
  if (school) return { label: `School question ${id.split(".").at(-1)}`, href: `/admin/questions/${id}` };
  const topic = await findTopic(id, true);
  if (topic)
    return {
      label: `${topic.course.shortTitle}: ${topicName(topic.topic)}`,
      href: `/c/${topic.course.id}/${topic.unit.slug}/learn/${topic.topic.slug}`,
    };
  const unit = await findUnit(id, true);
  if (unit)
    return {
      label: `${unit.course.shortTitle}: Unit ${unit.unit.number}, ${unit.unit.title}`,
      href: `/c/${unit.course.id}/${unit.unit.slug}/learn`,
    };
  return { label: `${id} (no longer on the site)`, href: null };
}

/** Where a comment lives: its unit, and its spot on that unit's Community page. */
export async function commentPlace(comment: { id: number; unit_id: string }): Promise<Place> {
  const found = await findUnit(comment.unit_id, true);
  if (!found) return { label: comment.unit_id, href: null };
  return {
    label: `${found.course.shortTitle} Unit ${found.unit.number}`,
    href: `/c/${found.course.id}/${found.unit.slug}/community#comment-${comment.id}`,
  };
}

const PAGE = 50;
type LogRow = {
  id: number;
  action: string;
  target: string;
  note: string | null;
  created_at: string;
  admin: { nickname: string } | null;
};

/** Newest first. `before` is the last id on the previous page. */
export async function loadLog(before: number | null) {
  const db = adminClient();
  let query = db
    .from("moderation_log")
    .select("id, action, target, note, created_at, admin:profiles!moderation_log_admin_id_fkey(nickname)")
    .order("id", { ascending: false })
    .limit(PAGE + 1);
  if (before) query = query.lt("id", before);
  const found = await rows<LogRow>(query);
  const page = found.slice(0, PAGE);
  const targets = page.map((r) => parseTarget(r.target));
  const ids = <T extends "user" | "comment" | "report" | "class">(type: T) =>
    targets.flatMap((t) => (t.type === type && "id" in t ? [t.id] : []));
  const [users, comments, reports, classes] = await Promise.all([
    rows<{ id: string; nickname: string }>(db.from("profiles").select("id, nickname").in("id", ids("user"))),
    rows<{ id: number; unit_id: string }>(db.from("comments").select("id, unit_id").in("id", ids("comment"))),
    rows<{ id: number; target_id: string }>(
      db.from("reports").select("id, target_id").in("id", ids("report")),
    ),
    rows<{ request_id: number; name: string }>(
      db
        .from("class_request_votes")
        .select("request_id, name")
        .in("request_id", ids("class"))
        .order("created_at")
        .limit(1000),
    ),
  ]);
  const entries = await Promise.all(
    page.map(async ({ target, ...row }, i) => {
      const t = targets[i]!;
      let place: Place = { label: target, href: null };
      if (t.type === "user")
        place = { label: users.find((u) => u.id === t.id)?.nickname ?? "Deleted user", href: null };
      if (t.type === "comment") {
        const comment = comments.find((c) => c.id === t.id);
        place = {
          label: `Comment ${t.id}${comment ? "" : " (deleted)"}`,
          href: comment ? (await commentPlace(comment)).href : null,
        };
      }
      if (t.type === "report") {
        const report = reports.find((r) => r.id === t.id);
        place = report ? await placeOf(report.target_id) : { label: `Report ${t.id} (deleted)`, href: null };
      }
      if (t.type === "feedback") place = { label: `Feedback ${t.id}`, href: "/admin/feedback" };
      if (t.type === "class") {
        const asked = classes.find((c) => c.request_id === t.id);
        place = {
          label: asked?.name ?? `Class request ${t.id} (deleted)`,
          href: asked ? "/admin/requests" : null,
        };
      }
      if (target === "announcement") place = { label: "Announcement", href: "/admin/announcements" };
      return { ...row, place };
    }),
  );
  return { entries, next: found.length > PAGE ? page.at(-1)!.id : null };
}
