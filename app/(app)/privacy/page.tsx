import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "../about/plain-page";

export const metadata: Metadata = { title: "Privacy", robots: { index: true, follow: true } };

export default function Privacy() {
  return (
    <PlainPage title="Privacy" draft>
      <p>
        Other students see your nickname, never your email. We don&apos;t show ads or sell your data. You can
        download your data or delete your account in{" "}
        <Link href="/settings#data" className="link">
          Settings
        </Link>
        .
      </p>

      <h2>Signing in</h2>
      <p>
        You sign in with Microsoft, using your @bcp.org account. We never see your password. Microsoft sends
        us your school email and an account ID, and it may send your name. If it does, we suggest your first
        name and last initial as a nickname, and you can change that on the first screen. The name stays in
        your sign-in record until you delete your account.
      </p>
      <p>
        Your Microsoft account belongs to the school, so Bellarmine&apos;s IT staff may be able to see that
        you signed in to Grade A+.
      </p>

      <h2>What we collect and why</h2>
      <ul>
        <li>
          <strong>Your school email</strong>, to check that you go to Bellarmine and to sign you in.
        </li>
        <li>
          <strong>Your nickname and settings</strong>, such as dark mode and whether other students can see
          you.
        </li>
        <li>
          <strong>Your courses and test dates</strong>, to plan what you study.
        </li>
        <li>
          <strong>Your study activity</strong>: the answers you give, quiz and game scores, mistakes,
          flashcards, topics you&apos;ve reviewed, and XP. This is how the site tracks your progress.
        </li>
        <li>
          <strong>Time studied</strong> in each unit, by day. The timer runs only while the page is open and
          you&apos;ve done something in the last minute. We also save the last unit and tab you opened, so you
          can pick up there.
        </li>
        <li>
          <strong>What you write or join</strong>: comments, helpful votes, reports, feedback, classes you ask
          us to add, and study groups. &quot;Report a problem&quot; also saves which page you were on.
        </li>
        <li>
          <strong>Sign-in records</strong>: when you signed in, plus technical details such as an IP address
          and browser type.
        </li>
      </ul>
      <p>We don&apos;t ask for your birthday, phone number, home address, photos, or contacts.</p>

      <h2>Cookies and visit counts</h2>
      <p>
        We use cookies to sign you in, keep you signed in, and remember your theme and motion settings. None
        of them are for ads or tracking. Answers you&apos;re still typing are saved in your browser, on that
        device only, until you hand them in, the quiz closes, or you sign out. Comments you&apos;re still
        writing are kept the same way, until you post them, close the tab, or sign out.
      </p>
      <p>
        Vercel Web Analytics counts page visits. It records the page, the time, the site you came from, your
        browser and device type, and a rough location such as a city. It doesn&apos;t use cookies, and the
        visits aren&apos;t tied to your account.
      </p>
      <p>
        To stop spam, we also count things like sign-ins and answers sent. Those counts use a scrambled code
        in place of your account, email, or IP address, and we clear them after about two days.
      </p>

      <h2>Who sees what</h2>
      <p>
        <strong>Other students</strong> see your nickname in these places:
      </p>
      <ul>
        <li>Leaderboards, with your XP.</li>
        <li>
          &quot;Who&apos;s studying&quot; in a unit, with your total time and this week&apos;s time there, how
          many of its topics you&apos;re Proficient in or have Mastered, and when you were last active.
        </li>
        <li>Comments you post.</li>
        <li>Study groups you join.</li>
      </ul>
      <p>
        You can turn off &quot;Show me on leaderboards and in Community&quot; in Settings. That takes you off
        the first two. Your comments still show your nickname, and people in your groups still see you there.
      </p>
      <p>
        <strong>Admins</strong> run the site. Their tools show your nickname, courses, XP, time studied, and
        whether you&apos;re muted, plus the reports, feedback, and class requests you send. Other students
        can&apos;t see any of those three, or that you asked for a class. Anyone who manages our database can
        see everything in it, including emails and answers.
      </p>
      <p>
        <strong>Supabase</strong> stores our data and handles sign-in. <strong>Vercel</strong> runs the
        website. Your data passes through both, and they keep short-term logs of requests.{" "}
        <strong>Microsoft</strong> knows when you use your account to sign in. We don&apos;t give your data to
        anyone else.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your data until you delete your account. If you don&apos;t use your account for two years, we
        delete it for you.
      </p>
      <p>
        When you delete a comment, its text is erased. If someone reported it, only admins can see the text,
        and it&apos;s erased once they&apos;ve handled the report. If it has replies, the thread stays and
        shows &quot;Deleted by author.&quot;
      </p>
      <p>
        We may make backup copies of the database by hand. Something you delete can stay in an older copy
        until we delete that copy.
      </p>

      <h2 id="deleting">Deleting your account</h2>
      <p>
        This erases your sign-in account, nickname, courses, progress, XP, study time, group memberships,
        votes, reports, feedback, and class requests. It can&apos;t be undone. A few things stay:
      </p>
      <ul>
        <li>
          <strong>Your comments</strong>, shown as &quot;Deleted user.&quot; They&apos;re no longer linked to
          you, so we can&apos;t find them for you later. If you want them gone, delete them first.
        </li>
        <li>
          <strong>Notes about admin actions</strong>, such as a hidden comment or a changed nickname. A note
          can include your old nickname.
        </li>
        <li>
          <strong>A mute, if you have one.</strong> We keep a scrambled code made from your email (a hash) and
          the end date, so a new account doesn&apos;t cancel the mute. We clear it within a day of the mute
          ending. A permanent mute has no end, so that code stays.
        </li>
        <li>
          <strong>Supabase&apos;s sign-in log.</strong> It lists your email next to events such as creating
          your account, signing in, and deleting your account. Each line is cleared after about a week.
        </li>
      </ul>

      <h2>Your choices</h2>
      <ul>
        <li>
          <strong>See it.</strong> &quot;Download my data&quot; in Settings gives you a file with everything
          we store about you: your account and settings, courses, answers, progress, time studied, comments,
          votes, groups, reports, feedback, class requests, and sign-in records.
        </li>
        <li>
          <strong>Fix it.</strong> Change your nickname, courses, and test dates in Settings. Ask us about
          anything else.
        </li>
        <li>
          <strong>Delete it.</strong> Use &quot;Delete my account&quot; in Settings.
        </li>
      </ul>
      <p>
        California has privacy laws, called the CCPA and CPRA, about seeing, correcting, and deleting your
        data and stopping its sale. No lawyer has told us whether they cover a site like this one. You have
        the choices above either way, and we don&apos;t sell data.
      </p>

      <h2>Questions</h2>
      <p>
        We don&apos;t have a contact address yet. Students can write to us in the{" "}
        <Link href="/settings#feedback" className="link">
          feedback box in Settings
        </Link>
        .
      </p>
    </PlainPage>
  );
}
