/* eslint-disable @next/next/no-img-element -- Already sized. <Image> would send its script to signed-in students too, since home is the same route. */
import type { StaticImageData } from "next/image";
import Link from "next/link";
import { BoardTable } from "@/components/groups/board-table";
import { Footer, Wordmark } from "@/components/shell/shell";
import { signUpMode } from "@/lib/env";
import { type Slide, Showcase } from "./showcase";
import cardsDark from "./shots/cards-dark.webp";
import cardsLight from "./shots/cards-light.webp";
import dark from "./shots/hero-dark.webp";
import dark640 from "./shots/hero-dark-640.webp";
import dark960 from "./shots/hero-dark-960.webp";
import light from "./shots/hero-light.webp";
import light640 from "./shots/hero-light-640.webp";
import light960 from "./shots/hero-light-960.webp";
import practiceDark from "./shots/practice-dark.webp";
import practiceLight from "./shots/practice-light.webp";
import readDark from "./shots/read-dark.webp";
import readLight from "./shots/read-light.webp";

const ALT =
  "The Bellcurve page for APUSH Unit 6, The Gilded Age. It shows 4 of 12 topics Proficient, tabs for Learn, Practice, Play, and Community, and the start of the notes for topic 6.2, Big business.";

/** The browser picks the smallest copy that's sharp at its width, so a phone doesn't download the laptop one. */
const picture = (sizes: StaticImageData[]) => ({
  src: sizes.at(-1)!.src,
  srcSet: sizes.map((s) => `${s.src} ${s.width}w`).join(", "),
  sizes: "(min-width: 1024px) 50vw, 100vw",
  width: sizes.at(-1)!.width,
  height: sizes.at(-1)!.height,
});

const size = ({ src, width, height }: StaticImageData) => ({ src, width, height });
const SLIDES: Slide[] = [
  {
    label: "Practice quiz",
    alt: "An APUSH practice question about which practice of large companies a critic would use against the law of competition. The wrong pick and the right answer, Standard Oil's secret rebates, are marked, and each choice has a reason under it.",
    light: size(practiceLight),
    dark: size(practiceDark),
  },
  {
    label: "Flashcards",
    alt: "An APUSH flashcard for the Pacific Railway Act, turned over, with buttons for Again, Hard, Good, and Easy that show when the card comes back.",
    light: size(cardsLight),
    dark: size(cardsDark),
  },
  {
    label: "Study guide",
    alt: "Notes from APUSH topic 6.2, Big business. A table compares vertical integration, taking over every step from raw material to sale, with horizontal integration, taking over rivals at the same step.",
    light: size(readLight),
    dark: size(readDark),
  },
];

const BOARD = [
  ["Alex", 2480],
  ["Jordan", 2115],
  ["Sam", 1860],
  ["Chris", 1540],
  ["Taylor", 1205],
].map(([nickname, xp], i) => ({ rank: i + 1, nickname: nickname as string, xp: xp as number, is_me: false }));

export function Landing() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="wrap flex h-(--header) items-center">
        <Wordmark />
      </header>
      <main className="flex-1">
        <section className="wrap grid items-center gap-10 pt-4 pb-16 lg:grid-cols-[1fr_1.1fr] lg:gap-12 lg:pt-8 lg:pb-24">
          <div>
            <h1 className="text-28 sm:text-40 max-w-lg">
              Study for your Bellarmine classes. Actually know it.
            </h1>
            <p className="text-17 text-muted mt-5 max-w-md">
              Study guides, practice questions, flashcards and games for honors and AP courses.
            </p>
            <Link href="/sign-in" className="btn btn-primary text-17 mt-8 px-6">
              Sign in or create an account
            </Link>
            <p className="text-13 text-muted mt-3">Use your @bcp.org email.</p>
          </div>
          {/* Gray with a shimmer until the picture arrives, like the rest of the site while it loads. */}
          <div className="rounded-card skeleton overflow-hidden border">
            <img
              {...picture([light640, light960, light])}
              alt={ALT}
              loading="eager"
              fetchPriority="high"
              className="relative z-10 block h-auto w-full dark:hidden"
            />
            {/* Lazy, so the theme that hides it never downloads it. */}
            <img
              {...picture([dark640, dark960, dark])}
              alt={ALT}
              loading="lazy"
              className="relative z-10 hidden h-auto w-full dark:block"
            />
          </div>
        </section>

        <section aria-labelledby="practice" className="border-t">
          <div className="wrap grid items-center gap-10 py-16 lg:grid-cols-[1fr_1.3fr] lg:gap-14 lg:py-24">
            <div>
              <h2 id="practice" className="text-28">
                Practice until it sticks
              </h2>
              <p className="text-17 text-muted mt-3 max-w-md">
                Quizzes that explain every answer, flashcards that come back before you forget, and a study
                guide for every unit.
              </p>
            </div>
            <Showcase slides={SLIDES} />
          </div>
        </section>

        <section aria-labelledby="compete" className="border-t">
          <div className="wrap grid items-center gap-10 py-16 lg:grid-cols-[1fr_1.3fr] lg:gap-14 lg:py-24">
            <div>
              <h2 id="compete" className="text-28">
                Compete with friends
              </h2>
              <p className="text-17 text-muted mt-3 max-w-md">
                Earn XP for every quiz and flashcard. Make a group with your friends and see who&apos;s on top
                this week.
              </p>
            </div>
            <div className="rounded-card border px-4 pt-2 pb-1">
              <BoardTable
                rows={BOARD}
                caption="Leaderboard, this week"
                me={{ nickname: "", visible: false }}
              />
            </div>
          </div>
        </section>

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
