import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "../about/plain-page";

export const metadata: Metadata = { title: "Terms", robots: { index: true, follow: true } };

export default function Terms() {
  return (
    <PlainPage title="Terms" draft>
      <p>These are the rules for using Bellcurve. If you use the site, you&apos;re agreeing to them.</p>

      <h2>Who can use it</h2>
      <p>
        Bellcurve is for Bellarmine students. You make an account with your own @bcp.org email. Don&apos;t use
        anyone else&apos;s email, and don&apos;t let anyone else use your account. We don&apos;t check that an
        address belongs to the person who typed it.
      </p>

      <h2>It&apos;s for studying</h2>
      <p>
        Use Bellcurve to learn and to practice. Don&apos;t use it to complete graded work, and don&apos;t use
        it during a quiz or test. Your teacher&apos;s rules and the school&apos;s rules still apply.
      </p>
      <p>
        Never post questions or answers from a real quiz, test, or graded assignment, even after you&apos;ve
        taken it.
      </p>

      <h2>It can be wrong</h2>
      <p>
        We check our study guides and questions against sources, and some mistakes will still get through. If
        your teacher says something different, go with your teacher. Use &quot;Report a mistake&quot; when you
        find one.
      </p>
      <p>We can&apos;t promise a grade or a score, or that the site will always be up.</p>

      <h2>Be respectful and play fair</h2>
      <ul>
        <li>
          Follow the{" "}
          <Link href="/community-guidelines" className="link">
            community guidelines
          </Link>{" "}
          when you post.
        </li>
        <li>
          Don&apos;t game the leaderboard. That includes scripts, extra accounts, and having someone else play
          for you.
        </li>
        <li>Don&apos;t try to break the site or get into other people&apos;s data.</li>
      </ul>
      <p>
        If you break these rules, an admin can remove your comments, change your nickname, reset your XP, or
        stop you from posting.
      </p>

      <h2>Who owns what</h2>
      <p>
        The study guides, questions, and code belong to the people who made Bellcurve. You can use them to
        study. Ask before you copy them anywhere else.
      </p>

      <h2>Who we&apos;re not</h2>
      <p>
        Bellcurve isn&apos;t affiliated with Bellarmine College Preparatory or the College Board, and neither
        one has approved it.
      </p>

      <h2>Your data</h2>
      <p>
        The{" "}
        <Link href="/privacy" className="link">
          privacy page
        </Link>{" "}
        says what we collect and how to delete it. You can stop using the site and delete your account at any
        time.
      </p>
    </PlainPage>
  );
}
