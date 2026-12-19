"use client";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import {
  deleteAccount,
  saveAppearance,
  saveProfile,
  sendFeedback,
  setCourse,
  signOut,
  signOutEverywhere,
} from "@/app/actions/account";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { applyAppearance } from "@/lib/appearance";
import { NOT_SAVED, PAST_DATE } from "@/lib/messages";

type Theme = "system" | "light" | "dark";
type Props = {
  nickname: string;
  visible: boolean;
  theme: Theme;
  reduceMotion: boolean | null;
  courses: { id: string; title: string; testDate: string | null }[];
  today: string;
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 border-t py-8 first:border-0">
      <h2 id={`${id}-title`} className="text-20 mb-5">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsForms(props: Props) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [theme, setTheme] = useState(props.theme);
  const [reduce, setReduce] = useState(props.reduceMotion);
  const [feedback, setFeedback] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const run = (work: () => Promise<{ error: string } | { ok: true }>, done: string, after?: () => void) =>
    start(async () => {
      const result = await work().catch(() => ({ error: NOT_SAVED }));
      if ("error" in result) return toast(result.error);
      toast(done);
      after?.();
    });

  const appearance = (nextTheme: Theme, nextReduce: boolean | null) => {
    setTheme(nextTheme);
    setReduce(nextReduce);
    applyAppearance(nextTheme, nextReduce);
    run(() => saveAppearance({ theme: nextTheme, reduceMotion: nextReduce }), "Saved.");
  };

  return (
    <div className="mt-6">
      <Section id="profile" title="Profile">
        <form
          // Not a form action: React would reset the form, and a refused nickname would vanish. "post" keeps the
          // nickname out of the address if someone saves before the page is ready.
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run(
              () =>
                saveProfile({
                  nickname: String(form.get("nickname")),
                  visible: form.get("visible") === "on",
                }),
              "Saved.",
            );
          }}
        >
          <label className="block max-w-sm">
            <span className="mb-1.5 block font-semibold">Nickname</span>
            <input
              name="nickname"
              defaultValue={props.nickname}
              minLength={2}
              maxLength={24}
              required
              autoComplete="off"
              className="field"
            />
          </label>
          <label className="mt-5 flex items-start gap-3">
            <input
              name="visible"
              type="checkbox"
              defaultChecked={props.visible}
              className="mt-0.5 size-5 accent-(--accent)"
            />
            <span>
              <span className="block font-semibold">Show me on leaderboards and in Community</span>
              <span className="text-muted block">
                When this is off, you won&apos;t appear in rankings or &quot;Who&apos;s studying.&quot;
                Comments you post still show your nickname, and group members still see you in the group.
              </span>
            </span>
          </label>
          <button className="btn mt-6" disabled={pending}>
            Save profile
          </button>
        </form>
      </Section>

      <Section id="courses" title="My courses">
        {props.courses.length === 0 ? (
          <p className="text-muted">
            You haven&apos;t added any courses.{" "}
            <Link href="/courses" className="link">
              See courses
            </Link>
          </p>
        ) : (
          <ul className="divide-y border-y">
            {props.courses.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-4 py-4">
                <span className="min-w-40 flex-1 font-semibold">{c.title}</span>
                <label className="text-muted flex items-center gap-2">
                  Next test
                  <input
                    type="date"
                    min={props.today}
                    defaultValue={c.testDate ?? ""}
                    className="field text-text w-auto"
                    // Typing a year passes through 0002, 0020, and 0202, so a past date waits until they leave the field.
                    onChange={({ target }) => {
                      if (target.validity.rangeUnderflow) return;
                      const testDate = target.value || null;
                      run(() => setCourse({ course: c.id, on: true, testDate }), "Test date saved.");
                    }}
                    onBlur={({ target }) => target.validity.rangeUnderflow && toast(PAST_DATE)}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-quiet"
                  aria-label={`Remove ${c.title}`}
                  onClick={() =>
                    run(() => setCourse({ course: c.id, on: false }), "Removed. Your progress is kept.")
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="appearance" title="Appearance">
        <fieldset>
          <legend className="mb-2 font-semibold">Theme</legend>
          <div className="flex flex-wrap gap-2">
            {(["system", "light", "dark"] as const).map((t) => (
              <label
                key={t}
                className="rounded-btn has-checked:border-accent has-focus-visible:outline-accent flex min-h-11 items-center gap-2 border px-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="theme"
                  checked={theme === t}
                  onChange={() => appearance(t, reduce)}
                  className="accent-(--accent)"
                />
                {t === "system" ? "System" : t === "light" ? "Light" : "Dark"}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-5 block max-w-sm">
          <span className="mb-1.5 block font-semibold">Motion</span>
          <select
            className="field"
            value={reduce === null ? "system" : reduce ? "reduce" : "full"}
            onChange={(e) =>
              appearance(theme, e.target.value === "system" ? null : e.target.value === "reduce")
            }
          >
            <option value="system">Same as my device</option>
            <option value="reduce">Reduce motion</option>
            <option value="full">Allow motion</option>
          </select>
        </label>
      </Section>

      <Section id="feedback" title="Feedback">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => sendFeedback(feedback),
              "Thanks. We read all of these.",
              () => setFeedback(""),
            );
          }}
        >
          <label className="block">
            <span className="mb-1.5 block font-semibold">Suggest a feature or a course</span>
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              required
              maxLength={1000}
              rows={4}
              className="field"
            />
          </label>
          <div className="mt-3 flex items-center justify-between">
            <button className="btn" disabled={pending || !feedback.trim()}>
              Send feedback
            </button>
            <span className="num text-13 text-muted">{feedback.length}/1000</span>
          </div>
        </form>
      </Section>

      <Section id="data" title="Your data">
        <p className="text-muted">
          Download everything we have about you, or delete it for good.{" "}
          <Link href="/privacy" className="link">
            How we handle your data
          </Link>
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href="/api/export" download className="btn">
            Download my data
          </a>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              setDeleteError("");
              setDeleting(true);
            }}
          >
            Delete my account
          </button>
        </div>
        <Dialog open={deleting} onClose={() => setDeleting(false)} title="Delete your account?">
          <form
            action={(form) =>
              start(async () => {
                const result = await deleteAccount(String(form.get("confirm"))).catch((problem) => {
                  unstable_rethrow(problem); // Deleting ends in a redirect, which arrives here as an error.
                  return { error: NOT_SAVED };
                });
                if (result?.error) setDeleteError(result.error);
              })
            }
          >
            <p>
              This erases your progress, XP, flashcards, and study time. It can&apos;t be undone. Comments you
              posted stay, shown as &quot;Deleted user.&quot;
            </p>
            <label className="mt-4 block">
              <span className="mb-1.5 block font-semibold">Type DELETE to confirm</span>
              <input name="confirm" autoComplete="off" required className="field" />
            </label>
            {deleteError && (
              <p role="alert" className="text-danger mt-3">
                {deleteError}
              </p>
            )}
            <button className="btn btn-danger mt-5 w-full" disabled={pending}>
              {pending ? "Deleting" : "Delete my account"}
            </button>
          </form>
        </Dialog>
      </Section>

      <Section id="sign-out" title="Sign out">
        <p className="text-muted">You stay signed in on this device until you sign out.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <form action={signOut}>
            <button className="btn">Sign out</button>
          </form>
          <form action={signOutEverywhere}>
            <button className="btn">Sign out everywhere</button>
          </form>
        </div>
      </Section>
    </div>
  );
}
