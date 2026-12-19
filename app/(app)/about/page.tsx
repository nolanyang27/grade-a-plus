import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "./plain-page";

export const metadata: Metadata = { title: "About", robots: { index: true, follow: true } };

export default function About() {
  return (
    <PlainPage title="About Grade A+">
      <p>
        A comprehensive study tool built for Bellarmine students: study guides, practice questions, flashcards
        and games for honors and AP classes.
      </p>
      <p>
        AI helps write the material. Sources are at the bottom of each topic. If something looks wrong, use
        &quot;Report a mistake&quot; on that page.
      </p>
      <p>
        Grade A+ is an independent project. It isn&apos;t affiliated with Bellarmine College Preparatory or
        the College Board.
      </p>
      <p>
        <Link href="/privacy" className="link">
          Privacy
        </Link>
      </p>
      <p>
        <Link href="/settings#feedback" className="link">
          Request a course or send feedback
        </Link>
      </p>
    </PlainPage>
  );
}
