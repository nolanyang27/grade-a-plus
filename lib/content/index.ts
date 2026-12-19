import "server-only";
import { cache } from "react";
import { loaders } from "@/generated";
import { filterCourse } from "./compile-filter";
import type { Course, Question, Topic, Unit } from "./types";

const PUBLIC = ["verified"] as const;
const ADMIN = ["verified", "review"] as const;
const store = new Map<string, Promise<Course | null>>();

async function load(id: string, admin: boolean): Promise<Course | null> {
  if (!Object.hasOwn(loaders, id)) return null;
  const key = `${id}:${admin}`;
  let course = store.get(key);
  if (!course) {
    const allowed = process.env.NODE_ENV === "development" ? (["draft", "review", "verified"] as const) : admin ? ADMIN : PUBLIC;
    course = loaders[id]!().then((m) => filterCourse(m.default as Course, [...allowed]));
    store.set(key, course);
  }
  return course;
}

export const getCourses = cache(async (admin = false): Promise<Course[]> =>
  (await Promise.all(Object.keys(loaders).map((id) => load(id, admin)))).filter((c) => c !== null)
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)));
export const getCourse = (id: string, admin = false) => load(id, admin);

export async function getUnit(courseId: string, unitSlug: string, admin = false): Promise<{ course: Course; unit: Unit } | null> {
  const course = await load(courseId, admin);
  const unit = course?.units.find((u) => u.slug === unitSlug);
  return course && unit ? { course, unit } : null;
}

/** Ids look like "apush.u5", "apush.u5.5-3", and "apush.u5.q0042", so the course and unit are in the id. */
export async function findUnit(id: string, admin = false) {
  const [course = "", unit = ""] = id.split(".");
  return getUnit(course, unit, admin);
}
export async function findQuestion(id: string, admin = false): Promise<{ course: Course; unit: Unit; topic: Topic; question: Question } | null> {
  const found = await findUnit(id, admin);
  const question = found?.unit.questions.find((q) => q.id === id);
  const topic = found?.unit.topics.find((t) => t.id === question?.topicId);
  return found && question && topic ? { ...found, question, topic } : null;
}
export async function findTopic(id: string, admin = false) {
  const found = await findUnit(id, admin);
  const topic = found?.unit.topics.find((t) => t.id === id);
  return found && topic ? { ...found, topic } : null;
}
