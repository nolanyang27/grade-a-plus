import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/lib/env";
import { PlainPage } from "../about/plain-page";

export const metadata: Metadata = { title: "Privacy", robots: { index: true, follow: true } };

export default function Privacy() {
  const emailCode = env().EMAIL_CODE === "on";
  return (
    <PlainPage title="Privacy" draft>
      <p>
        Other people on the site see your nickname, never your email. We don&apos;t show ads or sell your
        data. You can download your data or delete your account in{" "}
        <Link href="/settings#data" className="link">
          Settings
        </Link>
        .
      </p>

      <h2>Signing in</h2>
      {emailCode ? (
        <p>
          You make an account with your @bcp.org email and a password. To check that the address is yours, we
          email you a code to type in. That&apos;s the only email we send you. Accounts made before we did
          this weren&apos;t checked, so if someone made one with your address, tell a Bellcurve admin. They
          can give the account to you.
        </p>
      ) : (
        <p>
          You make an account with your @bcp.org email and a password. We don&apos;t check that the address is
          yours, because we don&apos;t send you email. So anyone who types an @bcp.org address can get in, and
          someone could sign up with yours. If that happens, tell a Bellcurve admin. They can give the account
          to you.
        </p>
      )}
      <p>
        Use a password you don&apos;t use anywhere else, and never the one for your school account. If another
        site leaks a password you reused, someone could use it to get into your account here too.
      </p>
      <p>
        We never store your password itself. Supabase keeps a scrambled version that can check a password but
        can&apos;t be turned back into one. If you forget it, an admin can set a temporary one. They see that
        one, so you have to pick your own the next time you sign in.
      </p>

      <h2>What we collect and why</h2>
      <ul>
        <li>
          <strong>Your school email and a password</strong>, to sign you in.
        </li>
        <li>
          <strong>Your nickname and settings</strong>, such as dark mode and whether other people can see you.
        </li>
        <li>
          <strong>Your courses and test dates</strong>, to plan what you study.
        </li>
        <li>
          <strong>Your study activity</strong>: the answers you give, quiz and game scores, mistakes,
          flashcards, what you star, topics you&apos;ve reviewed, and XP. This is how the site tracks your
          progress.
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
        We use cookies to sign you in, keep you signed in, remember your theme and motion settings, and
        remember that you&apos;ve signed in on this device, so someone guessing your password can&apos;t lock
        you out of it. None of them are for ads or tracking. Answers you&apos;re still typing are saved in
        your browser, on that device only, until you hand them in, the quiz closes, or you sign out. Comments
        you&apos;re still writing are kept the same way, until you post them, close the tab, or sign out.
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
        <strong>Anyone with an account</strong> can see your nickname in these places. We don&apos;t check
        that they go to Bellarmine, so don&apos;t pick a nickname that gives away who you are.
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
        can&apos;t see any of those three. Admins can look up an account by typing its whole email. Anyone who
        manages our database can see everything in it, including emails and answers.
      </p>
      <p>
        <strong>Supabase</strong> stores our data and handles sign-in. <strong>Vercel</strong> runs the
        website. Your data passes through both, and they keep short-term logs of requests.{" "}
        <strong>Resend</strong> emails an admin the name of each class you ask for and your note about it,
        without your email or nickname.{emailCode && " It also sends your sign-up code to your email."} We
        don&apos;t give your data to anyone else.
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
