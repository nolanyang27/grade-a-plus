import { Check, ChevronRight, Circle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CourseArt } from "@/components/ui/course-art";
import { Empty } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import type { User } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import type { Course } from "@/lib/content/types";
import { duration, pacificToday, plural, shortDate } from "@/lib/format";
import { upcoming } from "@/lib/learning/exam";
import { studyNext, type NextTopic } from "@/lib/learning/next";
import { progressOf } from "@/lib/learning/mastery";
import { currentUnit, greeting, outlineOf, planToday, type TodayPlan } from "@/lib/learning/today";
import { XP } from "@/lib/practice/outcome";
import { homeState, type HomeState } from "@/lib/state";
import { dailyView } from "@/lib/practice/daily";
import { Announcement } from "./announcement";
import { DailyQuestion } from "./daily";
import { weekRank } from "./rank";
import { WeeklyChallenge } from "./weekly";

const TABS: Record<string, string> = {
  learn: "Learn",
  practice: "Practice",
  play: "Play",
  community: "Community",
};

function Today({
  plan,
  hasCourses,
  anyCourses,
}: {
  plan: TodayPlan;
  hasCourses: boolean;
  anyCourses: boolean;
}) {
  const { items, minutes } = plan;
  return (
    <section aria-labelledby="today" className="rounded-card mt-6 border">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-5 pb-4">
        <h2 id="today" className="text-20">
          Today
        </h2>
      </div>
      {items.length > 0 && (
        <ul className="border-t">
          {items.map((item) => (
            <li key={item.key} className="border-b last:border-b-0">
              <Link href={item.href} className="hover:bg-surface flex min-h-14 items-center gap-4 px-5 py-3">
                {item.done ? (
                  <Check
                    size={20}
                    strokeWidth={1.5}
                    role="img"
                    aria-label="Done"
                    className="text-accent shrink-0"
                  />
                ) : (
                  <Circle size={20} strokeWidth={1.5} aria-hidden className="text-muted shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  <span className={item.done ? "text-muted" : "font-semibold"}>{item.label}</span>
                  {item.detail && !item.done && <span className="text-muted block">{item.detail}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {minutes === 0 && (
        <p className="text-muted border-t px-5 py-4">
          {!anyCourses ? (
            "Nothing to study yet."
          ) : !hasCourses ? (
            <>
              <Link href="/courses" className="link">
                Add a course
              </Link>{" "}
              to get started.
            </>
          ) : (
            <>
              {items.length > 0 ? "That's everything for today." : "You're caught up."}{" "}
              <a href="#courses" className="link">
                Pick a unit
              </a>{" "}
              to get ahead.
            </>
          )}
        </p>
      )}
    </section>
  );
}

function StudyNext({ items, courses }: { items: NextTopic[]; courses: Course[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="next" className="mt-12">
      <h2 id="next" className="text-20">
        What to study next
      </h2>
      <ul className="mt-3 divide-y border-y">
        {items.map((item) => {
          const course = courses.find((c) => c.units.some((u) => u.topics.some((t) => t.id === item.id)));
          return (
            <li key={item.id}>
              <Link href={item.href} className="row hover:bg-surface flex min-h-14 items-center gap-4 py-3">
                {course && <CourseArt course={course} className="w-11 shrink-0" sizes="44px" />}
                <span className="min-w-0 flex-1 font-semibold">{item.label}</span>
                <span className="text-muted shrink-0">{item.detail}</span>
                <ChevronRight size={18} strokeWidth={1.5} aria-hidden className="text-muted shrink-0" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Continue({ place, courses }: { place: User["lastPlace"]; courses: Course[] }) {
  const course = courses.find((c) => c.id === place?.course);
  const unit = course?.units.find((u) => u.id === place?.unit);
  const tab = place && TABS[place.tab];
  if (!course || !unit || !tab) return null;
  return (
    <section aria-label="Continue" className="mt-6 flex items-center justify-between gap-4 border-b pb-6">
      <p>
        <span className="text-muted">Last time: </span>
        {course.shortTitle} · Unit {unit.number} · {tab}
      </p>
      <Link href={`/c/${course.id}/${unit.slug}/${place.tab}`} className="btn">
        Continue
      </Link>
    </section>
  );
}

function MyCourses({ courses, state, lastUnit }: { courses: Course[]; state: HomeState; lastUnit?: string }) {
  const today = pacificToday();
  return (
    <section id="courses" aria-labelledby="my-courses" className="mt-12 scroll-mt-(--below-header)">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="my-courses" className="text-20">
          My courses
        </h2>
        <Link href="/courses#request" className="link flex min-h-11 items-center">
          Request a course
        </Link>
      </div>
      {courses.length === 0 ? (
        <div className="mt-4">
          <Empty
            action={
              <Link href="/courses" className="btn">
                See courses
              </Link>
            }
          >
            No courses yet.
          </Empty>
        </div>
      ) : (
        <ul className="mt-3 divide-y border-y">
          {courses.map((c) => {
            const unit = currentUnit(c, state, lastUnit);
            const { percent } = progressOf(
              c.units.flatMap((u) => u.topics.map((t) => t.id)),
              state.mastery,
            );
            const test = state.enrollments.find((e) => e.course === c.id)?.testDate;
            const exam = upcoming(c.exam?.date, today);
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-4">
                <CourseArt course={c} className="w-20 shrink-0 sm:w-24" sizes="96px" />
                <div className="min-w-0 flex-1 basis-[calc(100%-100px)] sm:basis-0">
                  <Link
                    href={`/c/${c.id}`}
                    className="hover:text-accent flex min-h-11 items-center font-semibold"
                  >
                    {c.title}
                  </Link>
                  {unit && (
                    <Link
                      href={`/c/${c.id}/${unit.slug}/learn`}
                      className="text-muted hover:text-accent -mt-1 flex min-h-11 items-center gap-1"
                    >
                      Unit {unit.number}: {unit.title}
                      <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="shrink-0" />
                    </Link>
                  )}
                </div>
                {c.units.length ? (
                  <div className="flex w-40 items-center gap-3">
                    <Progress value={percent} label={`${c.title} progress`} />
                    <span className="num text-13 text-muted">{percent}%</span>
                  </div>
                ) : (
                  <p className="text-muted w-40">Coming soon</p>
                )}
                <div className="text-13 text-muted ml-auto w-36 text-right">
                  {!test ? (
                    !exam && "No test date"
                  ) : test === exam ? null : test >= today ? (
                    `Test ${shortDate(test)}`
                  ) : (
                    <>
                      Last test {shortDate(test)}
                      <Link href="/settings#courses" className="link flex min-h-11 items-center justify-end">
                        Set the next one
                      </Link>
                    </>
                  )}
                  {exam && <p>AP exam {shortDate(exam)}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const Stat = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="text-13 text-muted">{name}</dt>
    <dd className="num mt-0.5">{children}</dd>
  </div>
);

export async function Home({ user }: { user: User }) {
  const [courses, state] = await Promise.all([getCourses(user.isAdmin), homeState()]);
  const [place, daily] = await Promise.all([
    user.visible ? weekRank(user.id, state.weekXp) : null,
    dailyView(
      user,
      state.enrollments.map((e) => e.course),
      // A topic id starts with its unit's, like "apush.u5.5-3", and a level is saved once they've practiced it.
      new Set(Object.keys(state.practicedAt).map((topic) => topic.split(".").slice(0, 2).join("."))),
    ),
  ]);
  const mine = state.enrollments.flatMap((e) => courses.find((c) => c.id === e.course) ?? []);
  const outline = courses.map(outlineOf);
  const plan = planToday(state, outline, pacificToday(), user.lastPlace?.unit);
  const listed = new Set(plan.items.flatMap((i) => i.topics ?? []));
  const next = studyNext(state, outline, listed, user.lastPlace?.unit);
  return (
    <div className="page">
      <h1 id="greeting" tabIndex={-1} className="text-28 outline-none">
        {greeting()}, {user.nickname.split(" ")[0]!.replace(/\.$/, "")}.
      </h1>
      {state.announcement && <Announcement key={state.announcement.id} {...state.announcement} />}
      <Today plan={plan} hasCourses={mine.length > 0} anyCourses={courses.length > 0} />
      <Continue place={user.lastPlace} courses={courses} />
      {daily && <DailyQuestion key={`${daily.day}:${daily.question.id}`} view={daily} xp={XP.daily} />}
      <MyCourses courses={mine} state={state} lastUnit={user.lastPlace?.unit} />
      <WeeklyChallenge courses={mine} state={state} />
      <StudyNext items={next} courses={mine} />
      <section aria-labelledby="week" className="mt-12">
        <h2 id="week" className="text-20">
          This week
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Stat name="XP">{state.weekXp.toLocaleString("en-US")}</Stat>
          <Stat name="Rank">
            {!user.visible ? (
              <span className="font-sans">Hidden in Settings</span>
            ) : place ? (
              `#${place.toLocaleString("en-US")}`
            ) : (
              "–"
            )}
          </Stat>
          <Stat name="Streak">
            {plural(state.streak, "day")}
            {state.streak > 0 && (
              <span className="text-13 text-muted block font-sans">
                {state.dayOff ? "Day off used" : "1 day off left"}
              </span>
            )}
          </Stat>
          <Stat name="Time studied">{duration(state.weekSeconds)}</Stat>
        </dl>
      </section>
    </div>
  );
}
