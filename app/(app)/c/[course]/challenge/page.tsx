import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuizPage } from "@/components/practice/quiz-page";
import { StartCard } from "@/components/practice/start-card";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { getCourse } from "@/lib/content";
import { pickChallenge } from "@/lib/practice/choose";
import { minutesFor } from "@/lib/practice/outcome";
import { param } from "@/lib/practice/params";

type Props = PageProps<"/c/[course]/challenge">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const course = await getCourse((await params).course);
  return { title: course ? `Course challenge · ${course.shortTitle}` : "Course challenge" };
}

export default async function Challenge({ params, searchParams }: Props) {
  const [user, { course: id }, search] = await Promise.all([requireUser(), params, searchParams]);
  const course = await getCourse(id, user.isAdmin);
  if (!course) notFound();
  const session = param(search, "session");
  const size = pickChallenge(course.units, {}, {}).length;
  return (
    <div className="page">
      {session ? (
        <QuizPage user={user} session={session} place="challenge" />
      ) : size ? (
        <StartCard
          title={`${course.shortTitle} course challenge`}
          questions={size}
          minutes={minutesFor("course_challenge", size)}
          effect="Questions from every unit. Topics you get fully right move up one level at a time, and a Proficient topic becomes Mastered. A miss moves that topic down one."
          input={{ kind: "course_challenge", course: course.id }}
          back={{ href: `/c/${course.id}`, label: "Back" }}
        />
      ) : (
        <>
          <h1 className="text-28">Course challenge</h1>
          <div className="mt-8">
            <Empty>No challenge for this course yet.</Empty>
          </div>
        </>
      )}
    </div>
  );
}
