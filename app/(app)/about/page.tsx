import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "./plain-page";

export const metadata: Metadata = { title: "About", robots: { index: true, follow: true } };

export default function About() {
  return (
    <PlainPage title="About Grade A+">
      <p>
        Grade A+ is a study site for Bellarmine students, mostly for honors and AP classes. Each unit has a
        study guide, practice questions, flashcards, games, and a place to ask other students for help.
      </p>

      <h2>Where the content comes from</h2>
      <p>
        We start with class materials and the outline for the course. For AP classes, that&apos;s the College
        Board&apos;s course description. We rewrite everything in our own words and list the sources at the
        bottom of each topic.
      </p>
      <p>
        Every topic is checked three times before it goes live. The first check compares each claim with its
        source. The second starts over and solves every question without looking at the answer. The third goes
        looking for mistakes. If the checks disagree, or no source backs a claim, we take it out.
      </p>
      <p>
        AI does a lot of the writing and checking, so a mistake can still get through. If something looks
        wrong, use &quot;Report a mistake&quot; on that page.
      </p>

      <h2>How mastery works</h2>
      <p>
        Each topic moves from Not started to Attempted, Familiar, Proficient, and Mastered as you answer
        questions. Questions you miss go to Review and stay there until you get them right.
      </p>

      <h2>Who we are</h2>
      <p>
        Grade A+ is an independent project. It isn&apos;t affiliated with Bellarmine College Preparatory or
        the College Board.
      </p>
      <p>
        There are no ads, and we don&apos;t sell your data. The{" "}
        <Link href="/privacy" className="link">
          privacy page
        </Link>{" "}
        has the details.
      </p>
      <p>
        Want your class added? Ask for it at the bottom of the{" "}
        <Link href="/courses#request" className="link">
          Courses page
        </Link>
        . For anything else, use the{" "}
        <Link href="/settings#feedback" className="link">
          feedback box in Settings
        </Link>
        .
      </p>
    </PlainPage>
  );
}
