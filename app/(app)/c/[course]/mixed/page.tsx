import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuizPage } from "@/components/practice/quiz-page";
import { StartCard } from "@/components/practice/start-card";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { getCourse } from "@/lib/content";
import { pickMixed } from "@/lib/learning/mixed";
import { minutesFor } from "@/lib/practice/outcome";
import { param } from "@/lib/practice/params";
import { courseState } from "@/lib/state";

type Props = PageProps<"/c/[course]/mixed">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const course = await getCourse((await params).course);
  return { title: course ? `Mixed review · ${course.shortTitle}` : "Mixed review" };
}

export default async function MixedReview({ params, searchParams }: Props) {
  const [user, { course: id }, search] = await Promise.all([requireUser(), params, searchParams]);
  const course = await getCourse(id, user.isAdmin);
  if (!course) notFound();
  const session = param(search, "session");
  if (session)
    return (
      <div className="page">
        <QuizPage user={user} session={session} place="course" />
      </div>
    );
  const { mastery } = await courseState(course.id);
  const size = pickMixed(
    course.units.flatMap((u) => u.questions),
    mastery,
    {},
  ).length;
  return (
    <div className="page">
      {size ? (
        <StartCard
          title={`${course.shortTitle} mixed review`}
          questions={size}
          minutes={minutesFor("mixed", size)}
          effect="Questions from topics you've practiced, with more from ones you're weaker on or haven't seen in a while. Your topic levels don't change."
          input={{ kind: "mixed", course: course.id }}
          back={{ href: `/c/${course.id}`, label: "Back" }}
        />
      ) : (
        <>
          <h1 className="text-28">Mixed review</h1>
          <div className="mt-8">
            <Empty
              action={
                <Link href={`/c/${course.id}`} className="btn">
                  Back to course
                </Link>
              }
            >
              Take a quiz on two topics in this course, then come back to review them together.
            </Empty>
          </div>
        </>
      )}
    </div>
  );
}
