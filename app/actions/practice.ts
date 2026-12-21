"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, actorAnd, BAD_INPUT, type Failure } from "@/lib/action";
import type { User } from "@/lib/auth";
import { normalize } from "@/lib/community/text";
import { findQuestion, findTopic, findUnit, getCourse } from "@/lib/content";
import type { Question } from "@/lib/content/types";
import {
  choiceOrders,
  FIX,
  pickChallenge,
  pickTopicQuiz,
  pickUltra,
  pickUnitTest,
  pickWeekly,
  shuffle,
  STARRED,
  ULTRA_PACE,
} from "@/lib/practice/choose";
import { dailyQuestion, enrolledIn, openDaily, practicedUnits, type Asked } from "@/lib/practice/daily";
import { feedback, grade, guide, selfScorePassed, type Response } from "@/lib/practice/grade";
import { levelsAfter, scoreOf, XP } from "@/lib/practice/outcome";
import {
  findSession,
  finishedTest,
  mistakesIn,
  onlyTry,
  OPEN_FOR,
  orderOf,
  questions,
  readyToFinish,
  saveDraft,
  seenIn,
  topicLink,
  type SessionRow,
  weeklyPicks,
} from "@/lib/practice/session";
import type { Feedback, Guide, LevelChange, QuizKind, Results } from "@/lib/practice/types";
import { mondayOf, pacificToday } from "@/lib/format";
import { ultraOpen } from "@/lib/learning/mastery";
import { DAY_LIMIT } from "@/lib/messages";
import { allow } from "@/lib/rate-limit";
import { allStars } from "@/lib/stars";
import { courseState, unitState } from "@/lib/state";
import { adminClient, rpc } from "@/lib/supabase/admin";

/** `over` means this quiz can't go on, so the screen offers a new one. `closed` means it ran out of time. */
type Problem = Failure & { over?: true; closed?: true };
const MISSING: Problem = { error: "We couldn't find that quiz.", over: true };
const EXPIRED: Problem = {
  error: "This quiz closed after a day. The answers you handed in before that were saved.",
  over: true,
  closed: true,
};
const FINISHED: Problem = {
  error: "This quiz is already finished. Refresh to see your results.",
  over: true,
};
const TIME_UP: Problem = { error: "Time's up.", over: true, closed: true };
const closed = (row: SessionRow) => (row.kind === "ultra" ? TIME_UP : EXPIRED);
const CHANGED: Problem = { error: "We just updated this question. Refresh the page to keep going." };

const id = z.string().min(1).max(160);
const Start = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("topic_quiz"), topic: id }),
  z.object({ kind: z.literal("unit_test"), unit: id, timer: z.boolean().optional() }),
  z.object({ kind: z.literal("course_challenge"), course: id }),
  z.object({
    kind: z.literal("mistakes"),
    from: z.enum(["unit", "review"]),
    course: id.optional(),
    unit: id.optional(),
  }),
  z.object({ kind: z.literal("ultra"), unit: id }),
  z.object({ kind: z.literal("weekly"), course: id }),
  z.object({ kind: z.literal("starred") }),
]);

type Plan = {
  ref: string;
  course: string | null;
  unit: string | null;
  items: Question[];
  href: string;
  /** When it closes, if that isn't a day from now. */
  until?: number;
};

/** Picks the questions and where the quiz opens. Null when the topic, unit, or course doesn't exist. */
async function plan(user: User, input: z.infer<typeof Start>): Promise<Plan | null> {
  if (input.kind === "topic_quiz") {
    const found = await findTopic(input.topic, user.isAdmin);
    if (!found) return null;
    const { course, unit, topic } = found;
    const pool = unit.questions.filter((q) => q.topicId === topic.id);
    const items = pickTopicQuiz(pool, await seenIn("topic_id", topic.id));
    return {
      ref: topic.id,
      course: course.id,
      unit: unit.id,
      items,
      href: `/c/${course.id}/${unit.slug}/practice`,
    };
  }
  if (input.kind === "unit_test") {
    const found = await findUnit(input.unit, user.isAdmin);
    if (!found) return null;
    const { course, unit } = found;
    const [state, seen, next] = await Promise.all([
      unitState(unit.id),
      seenIn("question_id", unit.id),
      finishedTest(unit.id),
    ]);
    const items = pickUnitTest(unit.questions, state.mastery, seen, next);
    return {
      ref: unit.id,
      course: course.id,
      unit: unit.id,
      items,
      href: `/c/${course.id}/${unit.slug}/practice`,
    };
  }
  if (input.kind === "course_challenge") {
    const course = await getCourse(input.course, user.isAdmin);
    if (!course) return null;
    const [state, seen] = await Promise.all([courseState(course.id), seenIn("question_id", course.id)]);
    const items = pickChallenge(course.units, state.mastery, seen);
    return { ref: course.id, course: course.id, unit: null, items, href: `/c/${course.id}/challenge` };
  }
  if (input.kind === "ultra") {
    const found = await findUnit(input.unit, user.isAdmin);
    if (!found) return null;
    const { course, unit } = found;
    const [state, seen] = await Promise.all([unitState(unit.id), seenIn("question_id", unit.id)]);
    if (!ultraOpen(unit, state.mastery)) return null;
    const items = pickUltra(unit.questions, seen);
    return {
      ref: unit.id,
      course: course.id,
      unit: unit.id,
      items,
      href: `/c/${course.id}/${unit.slug}/practice`,
      until: Date.now() + items.length * ULTRA_PACE * 1000,
    };
  }
  if (input.kind === "weekly") {
    const course = await getCourse(input.course, user.isAdmin);
    if (!course) return null;
    const monday = mondayOf(pacificToday());
    const all = course.units.flatMap((u) => u.questions);
    return {
      ref: `${course.id}:${monday}`,
      course: course.id,
      unit: null,
      items: pickWeekly(course.id, all, monday),
      href: `/c/${course.id}/weekly`,
      // Midnight in California, or 1 am in the summer, after the last Sunday of the challenge.
      until: Date.parse(`${monday}T08:00:00Z`) + 7 * OPEN_FOR,
    };
  }
  if (input.kind === "starred") {
    const found = await questions(user, await allStars("question"));
    const items = shuffle(found).slice(0, STARRED);
    return {
      ref: "starred",
      course: null,
      unit: null,
      items: items.sort((a, b) => a.unit.id.localeCompare(b.unit.id)).map((f) => f.question),
      href: "/review",
    };
  }
  const { from, course, unit } = input;
  const found = unit ? await findUnit(unit, user.isAdmin) : null;
  if ((from === "unit" || unit) && !found) return null;
  const oldest = (await mistakesIn(user, { unit, course })).slice(0, FIX);
  return {
    ref: unit ?? course ?? "all",
    course: found?.course.id ?? course ?? null,
    unit: unit ?? null,
    // Grouped by unit, so study time lands on the right one.
    items: shuffle(oldest)
      .sort((a, b) => a.unit.id.localeCompare(b.unit.id))
      .map((f) => f.question),
    href: from === "unit" ? `/c/${found!.course.id}/${found!.unit.slug}/practice` : "/review",
  };
}

/** A weekly challenge's ref is the course and the Monday, like "apush:2026-12-14". */
const weekOf = (ref: string) => ref.slice(ref.lastIndexOf(":") + 1);

/** Said when a student already picked another course's weekly challenge this week. */
async function pickedAlready(user: User, ref: string) {
  const course = await getCourse(ref.slice(0, ref.lastIndexOf(":")), user.isAdmin);
  return `You picked the ${course?.shortTitle ?? "other"} challenge this week. New questions Monday.`;
}

/** Deals a quiz and returns its address. Opening that address is what loads the questions, now or after a refresh. */
export async function startQuiz(input: z.input<typeof Start>): Promise<Failure | { href: string }> {
  const user = await actor("quizStart");
  if ("error" in user) return user;
  const parsed = Start.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  // Checked after the minute's limit, so a start that was refused for going too fast doesn't use up the day.
  if (!(await allow("quizDay", user.id))) return { error: DAY_LIMIT };
  const quiz = await plan(user, parsed.data);
  if (!quiz) return { error: BAD_INPUT };
  if (!quiz.items.length) {
    if (parsed.data.kind === "mistakes") return { error: "No mistakes left here. Nice work." };
    return { error: "There are no questions here yet." };
  }
  if (parsed.data.kind === "weekly") {
    const picks = await weeklyPicks(user, weekOf(quiz.ref));
    if (picks.length && !picks.some((p) => p.ref === quiz.ref))
      return { error: await pickedAlready(user, picks[0]!.ref) };
  }
  const { data, error } = await adminClient()
    .from("activity_sessions")
    .insert({
      user_id: user.id,
      kind: parsed.data.kind,
      ref: quiz.ref,
      course_id: quiz.course,
      unit_id: quiz.unit,
      item_ids: quiz.items.map((q) => q.id),
      choice_orders: choiceOrders(quiz.items),
      expires_at: new Date(quiz.until ?? Date.now() + OPEN_FOR).toISOString(),
    })
    .select("id")
    .single();
  // Everyone gets one try at the weekly challenge, so starting it again opens the same one.
  const already = error?.code === "23505" && (await onlyTry(user, "weekly", quiz.ref));
  if (already) return { href: `${quiz.href}?session=${already.id}` };
  if (error) throw new Error(`start: ${error.code}`);
  // Two starts at once could each miss the other, so the oldest one stays and any other goes.
  if (parsed.data.kind === "weekly") {
    const [first] = await weeklyPicks(user, weekOf(quiz.ref));
    if (first && first.id !== data.id) {
      const gone = await adminClient().from("activity_sessions").delete().eq("id", data.id);
      if (gone.error) throw new Error(`start: ${gone.error.code}`);
      return { error: await pickedAlready(user, first.ref) };
    }
  }
  const timer = parsed.data.kind === "unit_test" && parsed.data.timer ? "&timer=1" : "";
  return { href: `${quiz.href}?session=${data.id}${timer}` };
}

/** Who is answering and which quiz, in one step, so a student waits less for the result. */
const answering = (session?: string) =>
  actorAnd("answer", (id) => (session ? findSession({ id }, session) : null));

/** The checks every answer goes through: the quiz is this student's, is open, and has this question. */
async function open(user: User, row: SessionRow | null, question: string) {
  if (!row) return MISSING;
  const found = await findQuestion(question, user.isAdmin);
  if (!row.item_ids.includes(question)) return { error: BAD_INPUT };
  if (!found) return CHANGED;
  return { row, found };
}

type Recorded =
  | { error: "not_found" | "not_in_session" | "finished" | "expired" }
  | { correct: boolean; xp: number; response: Response; repeat: true }
  | { correct: boolean; xp: number; capped: boolean; repeat: false };

/** Saves once. A second submit gets the first one's result back, so a retry can't change an answer or pay twice. */
/** A question in a course, as quizzes find it. */
const inCourse = (found: NonNullable<Awaited<ReturnType<typeof findQuestion>>>): Asked => ({
  question: found.question,
  label: found.course.title,
  courseId: found.course.id,
  unitId: found.unit.id,
  topicId: found.topic.id,
  link: topicLink(found),
});

async function record(
  user: User,
  row: SessionRow,
  asked: Asked,
  correct: boolean,
  response: Response,
): Promise<Problem | { feedback: Feedback }> {
  const { question } = asked;
  const written = question.kind === "frq";
  // Only course questions go on the review list. A school question has no unit to review it in.
  const inUnit = asked.unitId !== null && asked.courseId !== null;
  const saved = await rpc<Recorded>("record_answer", {
    p_user: user.id,
    p_session: row.id,
    p_question: question.id,
    p_topic: asked.topicId,
    p_unit: asked.unitId,
    p_course: asked.courseId,
    p_correct: correct,
    p_response: response,
    p_xp: written ? 0 : XP[row.kind as QuizKind],
    p_track_mistake: !written && inUnit,
  });
  if ("error" in saved)
    return {
      not_found: MISSING,
      not_in_session: { error: BAD_INPUT },
      finished: FINISHED,
      expired: closed(row),
    }[saved.error];
  revalidatePath("/", "layout");
  const attempt = saved.repeat ? saved : { ...saved, response };
  return { feedback: feedback(question, orderOf(row, question), attempt, asked.link) };
}

const Submission = z.object({
  session: z.uuid(),
  question: id,
  answer: z.union([
    z.strictObject({ choice: z.number().int().min(0).max(3) }),
    z.strictObject({ value: z.string().max(40) }),
    z.strictObject({ text: z.string().max(10_000) }),
  ]),
});

/** Grades one answer. For a written answer, returns the scoring guide instead. */
export async function answerQuestion(
  input: z.input<typeof Submission>,
): Promise<Problem | { feedback: Feedback } | { guide: Guide }> {
  const parsed = Submission.safeParse(input);
  const ready = await answering(parsed.data?.session);
  if ("error" in ready) return ready;
  if (!parsed.success) return { error: BAD_INPUT };
  const { user, value } = ready;
  const { question: questionId, answer } = parsed.data;
  const checked = await open(user, value, questionId);
  if ("error" in checked) return checked;
  const { row, found } = checked;
  const q = found.question;

  if (q.kind === "frq") {
    if (row.finished_at) return FINISHED;
    if (Date.parse(row.expires_at) < Date.now()) return closed(row);
    const text = "text" in answer ? normalize(answer.text) : "";
    if (!text) return { error: "Write your answer first." };
    const saved = await saveDraft(user, row, q.id, text);
    return saved ? { guide: guide(q, saved) } : FINISHED;
  }
  const graded = grade(q, orderOf(row, q), answer);
  if (!graded) return { error: q.kind === "numeric" ? "Enter a number, like 3.5." : BAD_INPUT };
  return record(user, row, inCourse(found), graded.correct, graded.response);
}

const SelfScore = z.object({ session: z.uuid(), question: id, points: z.array(z.boolean()).max(30) });

/** Saves how a student scored their own written answer. */
export async function selfScore(input: z.input<typeof SelfScore>): Promise<Problem | { feedback: Feedback }> {
  const parsed = SelfScore.safeParse(input);
  const ready = await answering(parsed.data?.session);
  if ("error" in ready) return ready;
  if (!parsed.success) return { error: BAD_INPUT };
  const { user, value } = ready;
  const { question, points } = parsed.data;
  const checked = await open(user, value, question);
  if ("error" in checked) return checked;
  const { row, found } = checked;
  if (found.question.kind !== "frq") return { error: BAD_INPUT };
  if (points.length !== found.question.rubric?.length) return CHANGED;
  if (row.finished_at) return FINISHED;
  const text = row.result?.drafts?.[question];
  if (!text) return { error: "Write your answer first." };
  return record(user, row, inCourse(found), selfScorePassed(points), { text, points });
}

/** Closes a quiz once every question is answered and works out the level changes. */
export async function finishQuiz(session: string): Promise<Problem | { results: Results }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z.uuid().safeParse(session);
  if (!parsed.success) return { error: BAD_INPUT };
  const row = await findSession(user, parsed.data);
  if (!row) return MISSING;
  const quiz = await readyToFinish(user, row);
  if (row.finished_at) return { results: quiz.results(row.result ?? {}) };
  // Ultra hard mode ends when the time does, with whatever is answered.
  const timeUp = row.kind === "ultra" && Date.parse(row.expires_at) <= Date.now();
  if (timeUp && !quiz.done.length) return TIME_UP;
  if (!timeUp && (!quiz.done.length || quiz.left > 0)) return { error: "Answer every question first." };
  const levels = levelsAfter(row.kind, quiz.done, quiz.mastery);
  const saved = await rpc<{ error: string } | { result: { levels: LevelChange[]; bonus: number } }>(
    "finish_session",
    {
      p_user: user.id,
      p_session: row.id,
      p_score: scoreOf(quiz.done).correct,
      p_levels: levels.map((l) => {
        const { unit, course } = quiz.place(l.topic);
        return { topic: l.topic, unit: unit.id, course: course.id, level: l.to };
      }),
      p_result: { levels },
    },
  );
  if ("error" in saved) return MISSING;
  revalidatePath("/", "layout");
  return { results: quiz.results(saved.result) };
}

const Daily = z.object({ question: id, choice: z.number().int().min(0).max(3) });

/** Grades the question of the day. Answering is what starts it, and a second answer gets the first one's result back. */
export async function answerDaily(input: z.input<typeof Daily>): Promise<Problem | { feedback: Feedback }> {
  const user = await actor("answer");
  if ("error" in user) return user;
  const parsed = Daily.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { question, choice } = parsed.data;
  const [enrolled, practiced] = await Promise.all([enrolledIn(), practicedUnits()]);
  const daily = await dailyQuestion(user, enrolled, practiced);
  // The day, their courses, or the questions changed while the page was open.
  if (daily?.asked.question.id !== question) return { error: "There's a new question. Refresh the page." };
  const row = daily.row ?? (await openDaily(user, daily));
  const graded = grade(daily.asked.question, orderOf(row, daily.asked.question), { choice });
  if (!graded) return { error: BAD_INPUT };
  const saved = await record(user, row, daily.asked, graded.correct, graded.response);
  if ("error" in saved) return saved;
  await rpc("finish_session", {
    p_user: user.id,
    p_session: row.id,
    p_score: saved.feedback.correct ? 1 : 0,
    p_levels: [],
    p_result: { levels: [] },
  });
  return saved;
}
