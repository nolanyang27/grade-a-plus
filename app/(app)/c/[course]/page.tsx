import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TestDate } from "@/components/practice/test-date";
import { TestPlanList } from "@/components/practice/test-plan";
import { CourseToggle } from "@/components/settings/course-toggle";
import { CourseArt } from "@/components/ui/course-art";
import { Empty } from "@/components/ui/empty";
import { MasteryIcon } from "@/components/ui/mastery";
import { Progress } from "@/components/ui/progress";
import { requireUser } from "@/lib/auth";
import { getCourse } from "@/lib/content";
import { duration, longDate, pacificToday, shortDate, weekdayDate } from "@/lib/format";
import { upcoming } from "@/lib/learning/exam";
import { progressOf } from "@/lib/learning/mastery";
import { outlineOf, testPlan } from "@/lib/learning/today";
import { pickChallenge } from "@/lib/practice/choose";
import { practiceTestText } from "@/lib/practice/summary";
import { courseState, early, homeState } from "@/lib/state";

type Props = PageProps<"/c/[course]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getCourse((await params).course))?.title ?? "Course" };
}

export default async function CoursePage({ params }: Props) {
  const { course: id } = await params;
  await early(() => courseState(id), homeState);
  const user = await requireUser();
  const course = await getCourse(id, user.isAdmin);
  if (!course) notFound();
  const [state, home] = await Promise.all([courseState(course.id), homeState()]);
  const total = progressOf(
    course.units.flatMap((u) => u.topics.map((t) => t.id)),
    state.mastery,
  );
  const questions = pickChallenge(course.units, {}, {}).length;
  const today = pacificToday();
  const test = upcoming(state.testDate, today);
  const exam = upcoming(course.exam?.date, today);
  const plan = testPlan(home, outlineOf(course), today, user.lastPlace?.unit);
  const late = upcoming(course.exam?.late, today);
  return (
    <div className="page">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-5">
          <CourseArt course={course} className="w-24 shrink-0 sm:w-32" sizes="128px" />
          <div className="min-w-0">
            <h1 className="text-28">{course.title}</h1>
            <p className="text-muted mt-1">{course.description}</p>
          </div>
        </div>
        <CourseToggle course={course.id} title={course.title} on={state.enrolled} />
      </div>
      <div className="mt-6 max-w-md">
        <Progress value={total.percent} label="Course progress" />
        <p className="text-muted mt-2">
          <span className="num text-text">{total.proficient}</span> of{" "}
          <span className="num text-text">{total.total}</span> topics Proficient
          {state.seconds > 0 && (
            <>
              , <span className="num text-text">{duration(state.seconds)}</span> studied
            </>
          )}
          {test && test !== exam && <>, next test {shortDate(test)}</>}
        </p>
        {(exam || late) && (
          <p className="text-muted mt-1">
            {exam && `AP exam: ${longDate(exam)}. `}
            {late && `Late testing: ${longDate(late)}.`}
          </p>
        )}
      </div>
      {course.units.length === 0 && (
        <div className="mt-8">
          <Empty>Coming soon</Empty>
        </div>
      )}
      {course.units.length > 0 && <h2 className="text-20 mt-10">Study guide</h2>}
      <ul className="mt-4 space-y-3 empty:hidden">
        {course.units.map((u) => {
          const p = progressOf(
            u.topics.map((t) => t.id),
            state.mastery,
          );
          return (
            <li
              key={u.id}
              className="rounded-card hover:bg-surface relative flex flex-wrap items-center gap-x-6 gap-y-3 border p-6"
            >
              <div className="min-w-60 flex-1">
                <h3 className="text-20">
                  <Link href={`/c/${course.id}/${u.slug}/learn`} className="after:absolute after:inset-0">
                    Unit {u.number}: {u.title}
                  </Link>
                </h3>
                {u.subtitle && <p className="text-muted">{u.subtitle}</p>}
              </div>
              <ul aria-label="Topic progress" className="flex flex-wrap gap-1.5">
                {u.topics.map((t) => (
                  <li key={t.id} className="flex">
                    <MasteryIcon level={state.mastery[t.id]} label={t.title} />
                  </li>
                ))}
              </ul>
              <p className="text-muted w-36 sm:text-right">
                <span className="num">{p.proficient}</span> of <span className="num">{p.total}</span>{" "}
                Proficient
              </p>
              <span aria-hidden className="btn btn-primary ml-auto">
                Open
              </span>
            </li>
          );
        })}
      </ul>
      {questions > 0 && (
        <section className="rounded-card mt-10 flex flex-wrap items-center justify-between gap-4 border p-6">
          <div>
            <h2 className="text-20">Practice test</h2>
            <p className="text-muted mt-1">{practiceTestText(questions, course.units.length)}</p>
          </div>
          <Link href={`/c/${course.id}/challenge`} className="btn">
            Take the test
          </Link>
        </section>
      )}
      {state.enrolled && course.units.length > 0 && (
        <section aria-labelledby="plan" className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div>
              <h2 id="plan" className="text-20 scroll-mt-(--below-header)">
                Cram plan
              </h2>
              <p className="text-muted mt-1">
                {plan && plan.daysLeft > 0
                  ? `Unit ${plan.unit.number}, test ${weekdayDate(plan.date)}`
                  : plan
                    ? "Your test is today. Good luck."
                    : test
                      ? "Your plan shows up two weeks before."
                      : "Pick your test date to get a plan for each day."}
              </p>
            </div>
            <TestDate course={course.id} date={test} today={today} />
          </div>
          {plan && plan.daysLeft > 0 && <TestPlanList course={course.id} plan={plan} />}
        </section>
      )}
      {course.units.length > 0 && (
        <section className="rounded-card mt-10 flex flex-wrap items-center justify-between gap-4 border p-6">
          <div>
            <h2 className="text-17">Review</h2>
            <p className="text-muted mt-1">Your mistakes and flashcards due</p>
          </div>
          <Link href={`/review?course=${course.id}`} className="btn">
            Review
          </Link>
        </section>
      )}
    </div>
  );
}
