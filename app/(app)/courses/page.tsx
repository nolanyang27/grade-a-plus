import type { Metadata } from "next";
import Link from "next/link";
import { CourseToggle } from "@/components/settings/course-toggle";
import { Empty } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { requireUser } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import { plural } from "@/lib/format";
import { progressOf } from "@/lib/learning/mastery";
import { homeState } from "@/lib/state";

export const metadata: Metadata = { title: "Courses" };

export default async function Courses() {
  const user = await requireUser();
  const [courses, state] = await Promise.all([getCourses(user.isAdmin), homeState()]);
  const mine = new Set(state.enrollments.map((e) => e.course));
  return (
    <div className="page">
      <h1 className="text-28">Courses</h1>
      {courses.length === 0 ? (
        <div className="mt-8">
          <Empty
            action={
              <Link href="/settings#feedback" className="btn">
                Ask for a course
              </Link>
            }
          >
            No courses yet. They&apos;re on the way. Add yours here once they&apos;re ready.
          </Empty>
        </div>
      ) : (
        <ul className="mt-8 divide-y border-y">
          {courses.map((c) => {
            const p = progressOf(
              c.units.flatMap((u) => u.topics.map((t) => t.id)),
              state.mastery,
            );
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-5">
                <div className="min-w-60 flex-1">
                  <h2 className="text-17">
                    <Link href={`/c/${c.id}`} className="hover:text-accent">
                      {c.title}
                    </Link>
                  </h2>
                  <p className="text-muted">{c.description}</p>
                  <p className="text-13 text-muted mt-1">
                    {c.level}, {plural(c.units.length, "unit")}
                  </p>
                </div>
                {mine.has(c.id) && (
                  <div className="w-32">
                    <Progress value={p.percent} label={`${c.title} progress`} />
                    <p className="num text-13 text-muted mt-1">{p.percent}%</p>
                  </div>
                )}
                <CourseToggle course={c.id} title={c.title} on={mine.has(c.id)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
