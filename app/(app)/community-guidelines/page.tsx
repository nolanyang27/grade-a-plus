import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "../about/plain-page";

export const metadata: Metadata = { title: "Community guidelines", robots: { index: true, follow: true } };

export default function Guidelines() {
  return (
    <PlainPage title="Community guidelines">
      <p>
        Each unit has a Community page where you can ask questions, share tips, and point out mistakes. Anyone
        with an account can read it and post, and they see your nickname.
      </p>
      <p>
        We don&apos;t check who people are. An account only means that someone typed an @bcp.org address, so
        the person you&apos;re talking to may not be a student, or who they say they are.
      </p>

      <h2>The rules</h2>
      <ul>
        <li>
          <strong>Be kind.</strong> No insults, slurs, or picking on anyone, including people who aren&apos;t
          here.
        </li>
        <li>
          <strong>Stay on topic.</strong> Keep it about the unit.
        </li>
        <li>
          <strong>Keep personal information out.</strong> That means full names, phone numbers, addresses,
          usernames, and schedules, both yours and other people&apos;s.
        </li>
        <li>
          <strong>No links or contact info.</strong> Comments are plain text.
        </li>
        <li>
          <strong>No test answers.</strong> Don&apos;t post questions or answers from a real quiz, test, or
          graded homework. Explaining how to solve a problem is fine.
        </li>
      </ul>

      <h2>Posting limits</h2>
      <p>
        You can post 10 comments and 20 replies a day, up to 500 characters each, with 20 seconds between
        posts. You can edit a comment for 15 minutes and delete it whenever you want.
      </p>

      <h2>Reporting a comment</h2>
      <p>
        If a comment breaks a rule, report it. When three different accounts report the same comment,
        it&apos;s hidden until an admin looks at it. We don&apos;t tell the person who reported them.
      </p>
      <p>
        Nobody watches reports around the clock. If someone might get hurt, tell an adult you trust right
        away. In an emergency, call 911.
      </p>

      <h2>What happens if you break a rule</h2>
      <p>
        An admin can hide or delete your comment, change your nickname, or mute you for a day, a week, or for
        good. A mute stops you from posting and editing comments. You can still use everything else. Deleting
        your account and making a new one doesn&apos;t end a mute.
      </p>
      <p>
        We keep a log of these decisions. If you think we got one wrong, tell us in the{" "}
        <Link href="/settings#feedback" className="link">
          feedback box in Settings
        </Link>
        .
      </p>
    </PlainPage>
  );
}
