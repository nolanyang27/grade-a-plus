import type { Metadata } from "next";
import Link from "next/link";
import { ClassRequest } from "@/components/settings/class-request";
import { CourseToggle } from "@/components/settings/course-toggle";
import { Empty } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { requireUser } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import { plural } from "@/lib/format";
import { progressOf } from "@/lib/learning/mastery";
import { CLASS_STATUS, type ClassStatus } from "@/lib/requests";
import { homeState } from "@/lib/state";
import { userClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Courses" };

/** This student's own requests, newest first. */
async function askedFor(): Promise<{ name: string; status: ClassStatus }[]> {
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
}

export default async function Courses() {
  const user = await requireUser();
  const [courses, state, asked] = await Promise.all([getCourses(user.isAdmin), homeState(), askedFor()]);
  const mine = new Set(state.enrollments.map((e) => e.course));
  return (
    <div className="page">
      <h1 className="text-28">Courses</h1>
      {courses.length === 0 ? (
        <div className="mt-8">
          <Empty>No courses yet. They&apos;re on the way. Add yours here once they&apos;re ready.</Empty>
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
      <section id="request" aria-labelledby="request-title" className="mt-14 scroll-mt-20">
        <h2 id="request-title" className="text-20">
          {courses.length ? "Don't see your class?" : "Ask for your class"}
        </h2>
        <p className="text-muted mt-1">
          Tell us what you&apos;re taking. We see how many students ask for each class.
        </p>
        <ClassRequest />
        {asked.length > 0 && (
          <>
            <h3 className="mt-8 font-semibold">Classes you asked for</h3>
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
