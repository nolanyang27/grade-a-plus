/* eslint-disable @next/next/no-img-element -- Already the right size. <Image> would send its script to signed-in students too, since home is the same route. */
import type { StaticImageData } from "next/image";
import Link from "next/link";
import { Footer, Wordmark } from "@/components/shell/shell";
import { CourseArt } from "@/components/ui/course-art";
import { getCourses } from "@/lib/content";
import { signUpMode } from "@/lib/env";
import { plural } from "@/lib/format";
import cardsDark from "./shots/cards-dark.webp";
import cardsLight from "./shots/cards-light.webp";
import heroDark from "./shots/hero-dark.webp";
import heroLight from "./shots/hero-light.webp";
import orderDark from "./shots/order-dark.webp";
import orderLight from "./shots/order-light.webp";
import practiceDark from "./shots/practice-dark.webp";
import practiceLight from "./shots/practice-light.webp";
import readDark from "./shots/read-dark.webp";
import readLight from "./shots/read-light.webp";

type Shot = { light: StaticImageData; dark: StaticImageData; alt: string };

const HERO: Shot = {
  light: heroLight,
  dark: heroDark,
  alt: "The Grade A+ page for APUSH Unit 6, The Gilded Age. It shows 4 of 12 topics Proficient, tabs for Learn, Practice, Play, and Community, and the start of the notes for topic 6.2, Big business.",
};

const STEPS: { title: string; body: string; shot: Shot }[] = [
  {
    title: "Read short notes",
    body: "Each topic is one page: the key terms, the people, and how it all connects. Tap a term to see what it means. Every line lists its source.",
    shot: {
      light: readLight,
      dark: readDark,
      alt: "Notes from APUSH topic 6.2. A table compares vertical integration, taking over every step from raw material to sale, with horizontal integration, taking over rivals at the same step.",
    },
  },
  {
    title: "Practice until it sticks",
    body: "After each question you see why every choice is right or wrong, so a miss still teaches you something. Topics go from Learning to Proficient to Mastered as you get them right.",
    shot: {
      light: practiceLight,
      dark: practiceDark,
      alt: "An APUSH practice question about which practice of large companies a critic would use against the law of competition. The wrong pick and the right answer, Standard Oil's secret rebates, are marked, and each choice has a reason under it.",
    },
  },
  {
    title: "Review before you forget",
    body: "Flashcards come back on a schedule. A card you know waits a few days. A card you miss comes back in 10 minutes.",
    shot: {
      light: cardsLight,
      dark: cardsDark,
      alt: "An APUSH flashcard for the Pacific Railway Act, turned over, with buttons for Again, Hard, Good, and Easy that show when the card comes back.",
    },
  },
  {
    title: "Play to lock it in",
    body: "Put events in order, sort them into groups, match terms to their meanings, or race the clock.",
    shot: {
      light: orderLight,
      dark: orderDark,
      alt: "The Order it game from APUSH Unit 6: six steps on the road to Chinese exclusion to drag into order, and a Check my order button.",
    },
  },
];

const ALSO = [
  [
    "A plan for each day",
    "Add your test date. In the two weeks before it, your dashboard tells you which topics to practice each day.",
  ],
  ["A cheat sheet for every unit", "The whole unit on one page, for the last look before class."],
  [
    "A discussion for every unit",
    "Ask and answer questions with other students. Moderated, with nicknames only.",
  ],
] as const;

/** The same picture in light and dark. A lazy one that is hidden never loads. */
function Picture({ shot, eager = false }: { shot: Shot; eager?: boolean }) {
  const props = (img: StaticImageData) => ({
    src: img.src,
    width: img.width,
    height: img.height,
    decoding: "async" as const,
  });
  return (
    <div className="rounded-card bg-bg overflow-hidden border">
      <img
        {...props(shot.light)}
        alt={shot.alt}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        className="block h-auto w-full dark:hidden"
      />
      <img {...props(shot.dark)} alt={shot.alt} loading="lazy" className="hidden h-auto w-full dark:block" />
    </div>
  );
}

const count = (n: number) => n.toLocaleString("en-US");

function SignUp({ className = "" }: { className?: string }) {
  return (
    <div className={className}>
      <Link href="/sign-in" className="btn btn-primary text-17 px-6">
        Sign in or create an account
      </Link>
      <p className="text-13 text-muted mt-3">Use your @bcp.org email.</p>
    </div>
  );
}

export async function Landing() {
  const courses = (await getCourses()).filter((c) => !c.isFixture && c.units.length > 0);
  const units = courses.flatMap((c) => c.units);
  const topics = units.reduce((n, u) => n + u.topics.length, 0);
  const questions = units.reduce((n, u) => n + u.questions.length, 0);
  const cards = units.reduce((n, u) => n + u.cards.length, 0);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="wrap flex h-(--header) items-center justify-between">
        <Wordmark />
        <Link href="/sign-in" className="btn btn-quiet -mr-3">
          Sign in
        </Link>
      </header>
      <main className="flex-1">
        <section className="wrap grid items-center gap-10 pt-6 pb-16 lg:grid-cols-[1fr_1.3fr] lg:gap-14 lg:pt-12 lg:pb-24">
          <div>
            <h1 className="text-28 sm:text-40 max-w-lg">
              Study for your Bellarmine classes. Actually know it.
            </h1>
            <p className="text-17 text-muted mt-5 max-w-md">
              Short notes, practice that explains every answer, and flashcards that come back before you
              forget. For honors and AP courses.
            </p>
            <SignUp className="mt-8" />
          </div>
          <Picture shot={HERO} eager />
        </section>

        <section aria-labelledby="how" className="border-t">
          <div className="wrap py-16 lg:py-24">
            <h2 id="how" className="text-28 max-w-xl">
              How you learn a unit
            </h2>
            <p className="text-17 text-muted mt-3 max-w-xl">
              Every unit has the same four parts. These are real pages from APUSH Unit 6, The Gilded Age.
            </p>
            <ol className="mt-12 space-y-16 lg:space-y-24">
              {STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className={`grid items-center gap-6 lg:gap-14 ${i % 2 ? "lg:grid-cols-[1.25fr_1fr]" : "lg:grid-cols-[1fr_1.25fr]"}`}
                >
                  <div className={i % 2 ? "lg:order-last" : ""}>
                    <p className="num text-13 text-muted">{i + 1} of 4</p>
                    <h3 className="text-20 mt-1">{step.title}</h3>
                    <p className="text-muted mt-2 max-w-md">{step.body}</p>
                  </div>
                  <Picture shot={step.shot} />
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="also" className="bg-surface border-y">
          <div className="wrap py-16">
            <h2 id="also" className="text-20">
              Also in every course
            </h2>
            <ul className="mt-6 grid gap-8 md:grid-cols-3">
              {ALSO.map(([title, body]) => (
                <li key={title}>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-muted mt-1">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {courses.length > 0 && (
          <section aria-labelledby="courses">
            <div className="wrap py-16 lg:py-24">
              <h2 id="courses" className="text-28">
                Courses
              </h2>
              <p className="text-17 text-muted mt-3">
                <span className="num text-text">{count(topics)}</span> topics,{" "}
                <span className="num text-text">{count(questions)}</span> practice questions, and{" "}
                <span className="num text-text">{count(cards)}</span> flashcards so far, with more units on
                the way.
              </p>
              <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-6">
                {courses.map((c) => (
                  <li key={c.id}>
                    <CourseArt course={c} />
                    <h3 className="text-15 mt-3 leading-snug font-semibold">{c.title}</h3>
                    <p className="text-13 text-muted mt-0.5">{plural(c.units.length, "unit")}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {signUpMode() !== "closed" && (
          <section aria-labelledby="start" className="border-t">
            <div className="wrap py-16 lg:py-24">
              <h2 id="start" className="text-28 max-w-lg">
                Start with the unit you have next.
              </h2>
              <Link href="/sign-in?view=create" className="btn btn-primary text-17 mt-6 px-6">
                Create your account
              </Link>
              <p className="text-13 text-muted mt-3">Use your @bcp.org email.</p>
            </div>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
