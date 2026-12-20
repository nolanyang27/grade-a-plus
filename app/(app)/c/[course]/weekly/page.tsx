import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { QuizPage } from "@/components/practice/quiz-page";
import { StartCard } from "@/components/practice/start-card";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { getCourse } from "@/lib/content";
import { mondayOf, pacificToday } from "@/lib/format";
import { pickWeekly } from "@/lib/practice/choose";
import { param } from "@/lib/practice/params";
import { onlyTry } from "@/lib/practice/session";

type Props = PageProps<"/c/[course]/weekly">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const course = await getCourse((await params).course);
  return { title: course ? `Weekly challenge · ${course.shortTitle}` : "Weekly challenge" };
}

export default async function Weekly({ params, searchParams }: Props) {
  const [user, { course: id }, search] = await Promise.all([requireUser(), params, searchParams]);
  const course = await getCourse(id, user.isAdmin);
  if (!course) notFound();
  const session = param(search, "session");
  if (session)
    return (
      <div className="page">
        <QuizPage user={user} session={session} place="weekly" />
      </div>
    );
  const monday = mondayOf(pacificToday());
  const started = await onlyTry(user, "weekly", `${course.id}:${monday}`);
  if (started) redirect(`/c/${course.id}/weekly?session=${started.id}`);
  const size = pickWeekly(
    course.id,
    course.units.flatMap((u) => u.questions),
    monday,
  ).length;
  return (
    <div className="page">
      {size ? (
        <StartCard
          title={`${course.shortTitle} weekly challenge`}
          questions={size}
          note="One try. New questions Monday."
          input={{ kind: "weekly", course: course.id }}
          back={{ href: "/", label: "Back" }}
        />
      ) : (
        <>
          <h1 className="text-28">Weekly challenge</h1>
          <div className="mt-8">
            <Empty>No challenge for this course yet.</Empty>
          </div>
        </>
      )}
    </div>
  );
}
