import "server-only";
import type { User } from "@/lib/auth";
import { findQuestion, findSchoolQuestion, getCourses, getSchool } from "@/lib/content";
import { SCHOOL_TOPIC } from "@/lib/content/school";
import type { Question } from "@/lib/content/types";
import { pacificToday } from "@/lib/format";
import { adminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";
import { dailyOrders, pickDaily } from "./choose";
import { feedback, publicQuestion } from "./grade";
import { attemptsIn, onlyTry, OPEN_FOR, orderOf, topicLink, type SessionRow } from "./session";
import type { Feedback, PublicQuestion, TopicLink } from "./types";

/** Where the day's question comes from: a unit of a course, or the school. School questions have no course or unit. */
export type Asked = {
  question: Question;
  label: string;
  courseId: string | null;
  unitId: string | null;
  topicId: string;
  link?: TopicLink;
};
type Daily = { day: string; asked: Asked; row: SessionRow | null };

/** The ids of the courses this student is taking. */
export async function enrolledIn(): Promise<string[]> {
  const { data, error } = await (await userClient()).from("enrollments").select("course_id");
  if (error) throw new Error(`enrollments: ${error.code} ${error.message}`);
  return data.map((e) => e.course_id);
}

/** Units where this student has finished at least one quiz or test. A level is saved for each topic it covered. */
export async function practicedUnits(): Promise<Set<string>> {
  const { data, error } = await (await userClient()).from("topic_mastery").select("unit_id");
  if (error) throw new Error(`topic_mastery: ${error.code} ${error.message}`);
  return new Set(data.map((m) => m.unit_id));
}

async function asked(id: string, admin: boolean): Promise<Asked | null> {
  const school = await findSchoolQuestion(id, admin);
  if (school) {
    const name = (await getSchool(admin))?.name ?? "";
    return { question: school, label: name, courseId: null, unitId: null, topicId: SCHOOL_TOPIC };
  }
  const found = await findQuestion(id, admin);
  return found
    ? {
        question: found.question,
        label: found.course.title,
        courseId: found.course.id,
        unitId: found.unit.id,
        topicId: found.topic.id,
        link: topicLink(found),
      }
    : null;
}

/**
 * Today's question: the one they've answered, or the one picked for them. The pools take turns: each course they take,
 * drawing only on units they've practiced, and the school's questions.
 */
export async function dailyQuestion(
  user: User,
  enrolled: string[],
  practiced: Set<string>,
): Promise<Daily | null> {
  const day = pacificToday();
  const [row, courses, school] = await Promise.all([
    onlyTry(user, "daily", day),
    getCourses(user.isAdmin),
    getSchool(user.isAdmin),
  ]);
  if (row) {
    const found = row.item_ids[0] && (await asked(row.item_ids[0], user.isAdmin));
    return found ? { day, asked: found, row } : null;
  }
  const pools = courses
    .filter((c) => enrolled.includes(c.id))
    .map((c) => ({
      id: c.id,
      questions: c.units.filter((u) => practiced.has(u.id)).flatMap((u) => u.questions),
    }));
  if (school)
    pools.push({ id: SCHOOL_TOPIC, questions: school.questions.filter((q) => !q.until || q.until >= day) });
  const picked = pickDaily(pools, day);
  const found = picked && (await asked(picked.id, user.isAdmin));
  return found ? { day, asked: found, row: null } : null;
}

/** Starts the day's one try. Two answers at the same moment share it. */
export async function openDaily(user: User, { day, asked }: Daily): Promise<SessionRow> {
  const { error } = await adminClient()
    .from("activity_sessions")
    .insert({
      user_id: user.id,
      kind: "daily",
      ref: day,
      course_id: asked.courseId,
      unit_id: asked.unitId,
      item_ids: [asked.question.id],
      choice_orders: dailyOrders(asked.question, user.id, day),
      expires_at: new Date(Date.now() + OPEN_FOR).toISOString(),
    });
  if (error && error.code !== "23505") throw new Error(`daily: ${error.code}`);
  const row = await onlyTry(user, "daily", day);
  if (!row) throw new Error("daily: no session");
  return row;
}

export type DailyView = { day: string; course: string; question: PublicQuestion; feedback: Feedback | null };

/** The question as this student should see it. The answer comes along only once they've answered. */
export async function dailyView(
  user: User,
  enrolled: string[],
  practiced: Set<string>,
): Promise<DailyView | null> {
  const daily = await dailyQuestion(user, enrolled, practiced);
  if (!daily) return null;
  const { day, asked, row } = daily;
  const { question } = asked;
  const [attempt] = row ? await attemptsIn(row.id) : [];
  const order = orderOf(
    { choice_orders: row?.choice_orders ?? dailyOrders(question, user.id, day) },
    question,
  );
  return {
    day,
    course: asked.label,
    question: publicQuestion(question, order, asked.unitId ?? ""),
    feedback: attempt ? feedback(question, order, attempt, asked.link) : null,
  };
}
