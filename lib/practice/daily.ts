import "server-only";
import type { User } from "@/lib/auth";
import { findQuestion, getCourses } from "@/lib/content";
import { pacificToday } from "@/lib/format";
import { adminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";
import { dailyOrders, pickDaily } from "./choose";
import { feedback, publicQuestion } from "./grade";
import {
  attemptsIn,
  onlyTry,
  OPEN_FOR,
  orderOf,
  questions,
  topicLink,
  type Found,
  type SessionRow,
} from "./session";
import type { Feedback, PublicQuestion } from "./types";

type Daily = { day: string; found: Found; row: SessionRow | null };

/** The ids of the courses this student is taking. */
export async function enrolledIn(): Promise<string[]> {
  const { data, error } = await (await userClient()).from("enrollments").select("course_id");
  if (error) throw new Error(`enrollments: ${error.code} ${error.message}`);
  return data.map((e) => e.course_id);
}

/** Today's question: the one they've answered, or the one picked for their courses. */
export async function dailyQuestion(user: User, enrolled: string[]): Promise<Daily | null> {
  const day = pacificToday();
  const [row, courses] = await Promise.all([onlyTry(user, "daily", day), getCourses(user.isAdmin)]);
  if (row) {
    const [found] = await questions(user, row.item_ids);
    return found ? { day, found, row } : null;
  }
  const mine = courses.filter((c) => enrolled.includes(c.id));
  const picked = pickDaily(
    mine.map((c) => ({ id: c.id, questions: c.units.flatMap((u) => u.questions) })),
    day,
  );
  const found = picked && (await findQuestion(picked.id, user.isAdmin));
  return found ? { day, found, row: null } : null;
}

/** Starts the day's one try. Two answers at the same moment share it. */
export async function openDaily(user: User, { day, found }: Daily): Promise<SessionRow> {
  const { error } = await adminClient()
    .from("activity_sessions")
    .insert({
      user_id: user.id,
      kind: "daily",
      ref: day,
      course_id: found.course.id,
      unit_id: found.unit.id,
      item_ids: [found.question.id],
      choice_orders: dailyOrders(found.question, user.id, day),
      expires_at: new Date(Date.now() + OPEN_FOR).toISOString(),
    });
  if (error && error.code !== "23505") throw new Error(`daily: ${error.code}`);
  const row = await onlyTry(user, "daily", day);
  if (!row) throw new Error("daily: no session");
  return row;
}

export type DailyView = { day: string; course: string; question: PublicQuestion; feedback: Feedback | null };

/** The question as this student should see it. The answer comes along only once they've answered. */
export async function dailyView(user: User, enrolled: string[]): Promise<DailyView | null> {
  const daily = await dailyQuestion(user, enrolled);
  if (!daily) return null;
  const { day, found, row } = daily;
  const { question, unit, course } = found;
  const [attempt] = row ? await attemptsIn(row.id) : [];
  const order = orderOf(
    { choice_orders: row?.choice_orders ?? dailyOrders(question, user.id, day) },
    question,
  );
  return {
    day,
    course: course.title,
    question: publicQuestion(question, order, unit.id),
    feedback: attempt ? feedback(question, order, attempt, topicLink(found)) : null,
  };
}
