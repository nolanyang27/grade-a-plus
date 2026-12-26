import "server-only";
import { topicName } from "@/lib/format";
import type { User } from "@/lib/auth";
import { findQuestion, findTopic, findUnit, getCourse } from "@/lib/content";
import type { Question } from "@/lib/content/types";
import type { MasteryMap } from "@/lib/learning/mastery";
import { adminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";
import { starsIn } from "@/lib/stars";
import type { Seen } from "./choose";
import { feedback, guide, publicQuestion, type Attempt, type Response } from "./grade";
import { scoreOf, type Outcome } from "./outcome";
import type { LevelChange, QuizKind, QuizView, Results, TopicLink } from "./types";

/** A quiz closes a day after it starts. */
export const OPEN_FOR = 24 * 3600 * 1000;

type Row = {
  id: string;
  kind: QuizKind;
  ref: string;
  item_ids: string[];
  choice_orders: Record<string, string>;
  started_at: string;
  expires_at: string;
  finished_at: string | null;
  /** Written answers waiting to be scored and how many, then the final levels once the quiz is finished. */
  result: { drafts?: Record<string, string>; count?: number; levels?: LevelChange[]; bonus?: number } | null;
};
type Found = NonNullable<Awaited<ReturnType<typeof findQuestion>>>;
type Saved = Attempt & { question_id: string };

const COLUMNS =
  "id, kind, ref, item_ids, choice_orders, started_at, expires_at, finished_at, result" as const;

const fail = (what: string, error: { code?: string; message: string }) => {
  throw new Error(`${what}: ${error.code} ${error.message}`);
};

/** Only this student's own quiz, found by their id from the verified token. Null for anything else. */
export async function findSession(user: Pick<User, "id">, id: string): Promise<Row | null> {
  const { data, error } = await adminClient()
    .from("activity_sessions")
    .select(COLUMNS)
    .eq("id", id)
    .eq("user_id", user.id)
    .neq("kind", "game")
    .maybeSingle();
  if (error) fail("session", error);
  return data;
}

export async function attemptsIn(session: string): Promise<Saved[]> {
  const { data, error } = await (
    await userClient()
  )
    .from("attempts")
    .select("question_id, correct, xp, response")
    .eq("session_id", session);
  if (error) fail("attempts", error);
  return data as Saved[];
}

/** The latest attempt at each question in a topic, unit, or course. */
export async function seenIn(column: "topic_id" | "question_id", id: string): Promise<Seen> {
  const query = (await userClient()).from("attempts").select("question_id, correct, created_at");
  const { data, error } = await (
    column === "topic_id" ? query.eq("topic_id", id) : query.like("question_id", `${id}.%`)
  )
    // The API returns 1,000 rows at most. Anything older than that counts as unseen.
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) fail("history", error);
  const seen: Seen = {};
  for (const a of data!) seen[a.question_id] ??= { correct: a.correct, at: a.created_at };
  return seen;
}

/** Their best finished run of ultra hard mode on a unit. Students can't read `item_ids`, so the server does. */
export async function bestUltra(
  user: Pick<User, "id">,
  unit: string,
): Promise<{ score: number; total: number } | null> {
  const { data, error } = await adminClient()
    .from("activity_sessions")
    .select("score, item_ids")
    .eq("user_id", user.id)
    .eq("kind", "ultra")
    .eq("ref", unit)
    .not("finished_at", "is", null)
    .order("score", { ascending: false })
    .limit(1);
  if (error) fail("ultra", error);
  const [best] = data!;
  return best ? { score: best.score ?? 0, total: best.item_ids.length } : null;
}

/** The student's one try at a week's challenge or a day's question, once they've started it. */
export async function onlyTry(
  user: Pick<User, "id">,
  kind: "weekly" | "daily",
  ref: string,
): Promise<Row | null> {
  const { data, error } = await adminClient()
    .from("activity_sessions")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .eq("kind", kind)
    .eq("ref", ref)
    .maybeSingle();
  if (error) fail(kind, error);
  return data;
}

/**
 * The weekly challenges this student started in the week that begins on `monday`, oldest first. Students pick one
 * course a week, so this is one row at most, unless they started more before that rule.
 */
export async function weeklyPicks(
  user: Pick<User, "id">,
  monday: string,
): Promise<{ id: string; ref: string }[]> {
  const { data, error } = await adminClient()
    .from("activity_sessions")
    .select("id, ref")
    .eq("user_id", user.id)
    .eq("kind", "weekly")
    .like("ref", `%:${monday}`)
    .order("started_at")
    .order("id");
  if (error) fail("weekly", error);
  return data!;
}

/** True once this student has finished a test on the unit. One that closed partway doesn't count. */
export async function finishedTest(unit: string): Promise<boolean> {
  const { data, error } = await (
    await userClient()
  )
    .from("activity_sessions")
    .select("id")
    .eq("kind", "unit_test")
    .eq("ref", unit)
    .not("finished_at", "is", null)
    .limit(1);
  if (error) fail("tests", error);
  return data!.length > 0;
}

/** Questions still in the mistakes bank, longest waiting first. Ones since removed from the site are skipped. */
export async function mistakesIn(user: User, where: { unit?: string; course?: string }): Promise<Found[]> {
  let query = (await userClient()).from("mistakes").select("question_id").is("cleared_at", null);
  if (where.unit) query = query.eq("unit_id", where.unit);
  if (where.course) query = query.eq("course_id", where.course);
  const { data, error } = await query.order("added_at");
  if (error) fail("mistakes", error);
  return questions(
    user,
    data!.map((m) => m.question_id),
  );
}

export async function questions(user: User, ids: string[]): Promise<Found[]> {
  return (await Promise.all(ids.map((id) => findQuestion(id, user.isAdmin)))).filter((f) => f !== null);
}

export const topicLink = ({ course, unit, topic }: Pick<Found, "course" | "unit" | "topic">): TopicLink => ({
  label: topicName(topic),
  href: `/c/${course.id}/${unit.slug}/learn/${topic.slug}`,
});
export const orderOf = (row: Pick<Row, "choice_orders">, q: Pick<Question, "id">) =>
  row.choice_orders[q.id] ?? "ABCD";

const outcomes = (found: Found[], saved: Saved[]): Outcome[] =>
  found.flatMap(({ question, topic }) => {
    const a = saved.find((s) => s.question_id === question.id);
    if (!a) return [];
    return [
      {
        topicId: topic.id,
        correct: a.correct,
        ...(question.kind === "frq" && { points: a.response?.points ?? [] }),
      },
    ];
  });

function resultsOf(
  row: Row,
  found: Found[],
  saved: Saved[],
  done: { levels?: LevelChange[]; bonus?: number },
): Results {
  const score = scoreOf(outcomes(found, saved));
  return {
    ...score,
    // Out of every question, so running out of time counts against them.
    ...(row.kind === "ultra" && { total: found.length }),
    xp: saved.reduce((sum, a) => sum + a.xp, done.bonus ?? 0),
    levels: (done.levels ?? []).flatMap((l) => {
      const topic = found.find((f) => f.topic.id === l.topic)?.topic;
      return topic ? [{ ...l, topic: topicName(topic) }] : [];
    }),
  };
}

async function titleOf(row: Row, admin: boolean): Promise<string> {
  if (row.kind === "mistakes") return "Fix your mistakes";
  if (row.kind === "starred") return "Starred questions";
  if (row.kind === "daily") return "Question of the day";
  if (row.kind === "weekly")
    return `${(await getCourse(row.ref.split(":")[0]!, admin))?.shortTitle ?? ""} weekly challenge`.trim();
  if (row.kind === "ultra")
    return `${(await findUnit(row.ref, admin))?.unit.title ?? ""}, ultra hard`.replace(/^, /, "");
  if (row.kind === "topic_quiz") return (await findTopic(row.ref, admin))?.topic.title ?? "Topic quiz";
  if (row.kind === "unit_test")
    return `${(await findUnit(row.ref, admin))?.unit.title ?? ""} unit test`.trim();
  return `${(await getCourse(row.ref, admin))?.shortTitle ?? ""} practice test`.trim();
}

/** A quiz as this student should see it right now. Answers come along only for questions they've answered. */
export async function loadQuiz(user: User, id: string): Promise<(QuizView & { ref: string }) | null> {
  const [row, saved] = await Promise.all([findSession(user, id), attemptsIn(id)]);
  if (!row) return null;
  const [found, starred] = await Promise.all([
    questions(user, row.item_ids),
    starsIn("question", row.item_ids),
  ]);
  const view: QuizView = {
    id: row.id,
    kind: row.kind,
    title: await titleOf(row, user.isAdmin),
    items: found.map((f) => publicQuestion(f.question, orderOf(row, f.question), f.unit.id)),
    answers: {},
    guides: {},
    elapsed: Math.round((Date.now() - Date.parse(row.started_at)) / 1000),
    left:
      row.kind === "ultra" ? Math.max(0, Math.ceil((Date.parse(row.expires_at) - Date.now()) / 1000)) : null,
    starred: [...starred],
    closed: false,
    results: row.finished_at ? resultsOf(row, found, saved, row.result ?? {}) : null,
  };
  for (const f of found) {
    const attempt = saved.find((a) => a.question_id === f.question.id);
    const draft = row.result?.drafts?.[f.question.id];
    if (attempt)
      view.answers[f.question.id] = feedback(f.question, orderOf(row, f.question), attempt, topicLink(f));
    else if (draft && f.question.kind === "frq") view.guides[f.question.id] = guide(f.question, draft);
  }
  const unanswered = view.items.some((q) => !view.answers[q.id]);
  // Ultra hard mode with something answered isn't closed: the page hands it in as soon as it opens.
  const handIn = row.kind === "ultra" && saved.length > 0;
  if (!row.finished_at && unanswered && !handIn && Date.parse(row.expires_at) < Date.now()) {
    view.closed = true;
    view.results = resultsOf(row, found, saved, {});
  }
  return { ...view, ref: row.ref };
}

/** What finishing needs. `left` is how many questions still need an answer. */
export async function readyToFinish(user: User, row: Row) {
  const [saved, found] = await Promise.all([attemptsIn(row.id), questions(user, row.item_ids)]);
  const done = outcomes(found, saved);
  const topics = [...new Set(done.map((o) => o.topicId))];
  const { data, error } = await (
    await userClient()
  )
    .from("topic_mastery")
    .select("topic_id, level")
    .in("topic_id", topics);
  if (error) fail("mastery", error);
  return {
    done,
    left: found.length - done.length,
    mastery: Object.fromEntries(data!.map((m) => [m.topic_id, m.level])) as MasteryMap,
    place: (topicId: string) => found.find((f) => f.topic.id === topicId)!,
    results: (result: { levels?: LevelChange[]; bonus?: number }) => resultsOf(row, found, saved, result),
  };
}

/**
 * Keeps a written answer before it's scored, so a refresh doesn't lose it. The first version stands. Writes only if
 * no other answer was saved since the row was read, and reads it again if one was. Null once the quiz is finished.
 */
export async function saveDraft(
  user: User,
  row: Row,
  question: string,
  text: string,
): Promise<string | null> {
  for (let now: Row | null = row; now && !now.finished_at; now = await findSession(user, row.id)) {
    const { drafts = {}, count = 0 } = now.result ?? {};
    if (drafts[question]) return drafts[question];
    const update = adminClient()
      .from("activity_sessions")
      .update({ result: { drafts: { ...drafts, [question]: text }, count: count + 1 } })
      .eq("id", row.id)
      .eq("user_id", user.id)
      .is("finished_at", null);
    const { data, error } = await (
      now.result ? update.eq("result->>count", String(count)) : update.is("result", null)
    ).select("id");
    if (error) fail("draft", error);
    if (data!.length) return text;
  }
  return null;
}

export type { Found, Row as SessionRow, Response };
