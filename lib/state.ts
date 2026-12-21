import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { MasteryMap } from "@/lib/learning/mastery";
import { userClient } from "@/lib/supabase/server";

export type UnitState = {
  mastery: MasteryMap;
  reviewed: string[];
  /** card id → when it's due */
  cards: Record<string, string>;
  mistakes: string[];
  seconds: number;
  best: Record<string, number>;
};
export type CourseState = {
  mastery: MasteryMap;
  seconds: number;
  enrolled: boolean;
  testDate: string | null;
};
export type HomeState = {
  enrollments: { course: string; testDate: string | null }[];
  mastery: MasteryMap;
  practicedAt: Record<string, string>;
  reviewed: string[];
  reviewedToday: string[];
  cards: { id: string; course: string; unit: string; due: string }[];
  mistakes: { id: string; course: string; unit: string }[];
  doneToday: { kind: string; ref: string }[];
  cardReviewsToday: number;
  units: Record<string, string>;
  weekXp: number;
  weekSeconds: number;
  streak: number;
  /** Whether this week's day off from the streak is used. */
  dayOff: boolean;
  /** This week's challenges they've started. `ref` is the course and the Monday. */
  weekly: { id: string; ref: string; done: boolean; score: number | null; total: number }[];
  announcement: { id: number; title: string; body: string } | null;
};

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (await userClient()).rpc(name, args);
  if (error) throw new Error(`${name}: ${error.code} ${error.message}`);
  return data as T;
}
/** One database round trip per page. Cached for the length of a request. */
export const unitState = cache((unitId: string) => call<UnitState>("get_unit_state", { p_unit: unitId }));
export const courseState = cache((courseId: string) =>
  call<CourseState>("get_course_state", { p_course: courseId }),
);
export const homeState = cache(() => call<HomeState>("get_home_state"));

/**
 * Starts a page's reads while requireUser() is still checking the student, so the page waits for one database trip
 * instead of two. They run as the student, so row-level security still applies, and the page uses them only once
 * requireUser() passes. Each read must be cached for the request, like the ones above, so the page's own call gets the
 * same answer. An error still reaches the page when it awaits the read. Skipped without a session cookie, where they
 * could only fail.
 */
export async function early(...reads: (() => Promise<unknown>)[]) {
  if (!(await cookies()).getAll().some((c) => c.name.includes("-auth-token"))) return;
  for (const read of reads) read().catch(() => {});
}
