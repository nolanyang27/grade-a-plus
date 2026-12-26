import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { ClassRequest } from "@/components/settings/class-request";
import { CourseToggle } from "@/components/settings/course-toggle";
import { CourseArt } from "@/components/ui/course-art";
import { Empty } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { requireUser } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import type { Course } from "@/lib/content/types";
import { plural } from "@/lib/format";
import { progressOf } from "@/lib/learning/mastery";
import { CLASS_STATUS, type ClassStatus } from "@/lib/requests";
import { early, homeState, type HomeState } from "@/lib/state";
import { userClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Courses" };

function Tiles({
  courses,
  mastery,
  mine,
}: {
  courses: Course[];
  mastery: HomeState["mastery"];
  mine: boolean;
}) {
  return (
    <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4">
      {courses.map((c) => {
        const { percent } = progressOf(
          c.units.flatMap((u) => u.topics.map((t) => t.id)),
          mastery,
        );
        return (
          <li key={c.id} className="tile relative">
            <CourseArt course={c} />
            <div className="mt-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-17 leading-snug">
                  <Link href={`/c/${c.id}`} className="after:absolute after:inset-0">
                    {c.title}
                  </Link>
                </h3>
                <p className="text-13 text-muted mt-0.5">
                  {c.units.length ? plural(c.units.length, "unit") : "Coming soon"}
                </p>
              </div>
              <CourseToggle course={c.id} title={c.title} on={mine} compact />
            </div>
            {mine && c.units.length > 0 && (
              <div className="mt-2">
                <Progress value={percent} label={`${c.title} progress`} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** This student's own requests, newest first. */
const askedFor = cache(async (): Promise<{ name: string; status: ClassStatus }[]> => {
  const { data, error } = await (
    await userClient()
  )
    .from("class_request_votes")
    .select("name, class_requests(status)")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`class requests: ${error.message}`);
  const rows = data as unknown as { name: string; class_requests: { status: ClassStatus } }[];
  return rows.map((r) => ({ name: r.name, status: r.class_requests.status }));
});

export default async function Courses() {
  await early(homeState, askedFor);
  const user = await requireUser();
  const [courses, state, asked] = await Promise.all([getCourses(user.isAdmin), homeState(), askedFor()]);
  const added = new Set(state.enrollments.map((e) => e.course));
  const mine = courses.filter((c) => added.has(c.id));
  const rest = courses.filter((c) => !added.has(c.id));
  return (
    <div className="page">
      <h1 className="text-28">Courses</h1>
      {courses.length === 0 && (
        <div className="mt-8">
          <Empty>No courses yet.</Empty>
        </div>
      )}
      {mine.length > 0 && (
        <section aria-labelledby="mine" className="mt-8">
          <h2 id="mine" className="text-20">
            My courses
          </h2>
          <Tiles courses={mine} mastery={state.mastery} mine />
        </section>
      )}
      {rest.length > 0 && (
        <section aria-labelledby="rest" className={mine.length ? "mt-14" : "mt-8"}>
          <h2 id="rest" className={mine.length ? "text-20" : "sr-only"}>
            {mine.length ? "More courses" : "All courses"}
          </h2>
          <Tiles courses={rest} mastery={state.mastery} mine={false} />
        </section>
      )}
      <section id="request" aria-labelledby="request-title" className="mt-16 scroll-mt-(--below-header)">
        <h2 id="request-title" className="text-20">
          Request a course
        </h2>
        <ClassRequest />
        {asked.length > 0 && (
          <>
            <h3 className="mt-8 font-semibold">Courses you requested</h3>
            <ul className="mt-2 max-w-lg divide-y border-y">
              {asked.map((c) => (
                <li key={c.name} className="flex justify-between gap-4 py-3">
                  <span className="min-w-0 break-words">{c.name}</span>
                  <span className="text-muted shrink-0">{CLASS_STATUS[c.status]}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
