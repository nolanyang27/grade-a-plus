"use client";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import {
  deleteAccount,
  saveAppearance,
  saveProfile,
  sendFeedback,
  setCourse,
  signOut,
  signOutEverywhere,
} from "@/app/actions/account";
import { SupportPanel } from "@/components/community/support-panel";
import { Dialog } from "@/components/ui/dialog";
import { PasswordField } from "@/components/ui/password-field";
import { useToast } from "@/components/ui/toast";
import { ChangePassword } from "./change-password";
import { ABOUT_LINKS, NOT_AFFILIATED } from "@/lib/about";
import { applyAppearance } from "@/lib/appearance";
import { needsSupport } from "@/lib/community/harm";
import { clearDrafts } from "@/lib/drafts";
import { NOT_SAVED, PAST_DATE, SLOW_DOWN } from "@/lib/messages";

type Theme = "system" | "light" | "dark";
type Props = {
  nickname: string;
  visible: boolean;
  theme: Theme;
  reduceMotion: boolean | null;
  courses: { id: string; title: string; testDate: string | null }[];
  today: string;
};
/** What went wrong with one field. `retry` is for changes that save on their own, with no button to press again. */
type Trouble = { error: string; retry?: () => void };

/** The password box in the delete dialog. Change password has fields called "current" and "password" on this page. */
const DELETE_PASSWORD = "delete-password";

const focusOn = (field: string) => document.getElementById(field)?.focus();

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-(--below-header) border-t py-8 first:border-0"
    >
      <h2 id={`${id}-title`} className="text-20 mb-5">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Problem({ field, trouble }: { field: string; trouble?: Trouble }) {
  return (
    <div className="w-full has-[[role=alert]:empty]:hidden">
      <p id={`${field}-error`} role="alert" className="text-danger mt-1.5">
        {trouble?.error}
      </p>
      {trouble?.retry && (
        <button
          type="button"
          className="link min-h-11"
          onClick={() => {
            focusOn(field); // This button is about to go away.
            trouble.retry!();
          }}
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function SettingsForms(props: Props) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [theme, setTheme] = useState(props.theme);
  useEffect(() => {
    const follow = (e: Event) => setTheme((e as CustomEvent<Theme>).detail);
    addEventListener("theme", follow);
    return () => removeEventListener("theme", follow);
  }, []);
  const [reduce, setReduce] = useState(props.reduceMotion);
  const [feedback, setFeedback] = useState("");
  const [support, setSupport] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [troubles, setTroubles] = useState<Record<string, Trouble | undefined>>({});
  const [refused, setRefused] = useState<{ field: string } | null>(null);
  useEffect(() => {
    if (refused) focusOn(refused.field);
  }, [refused]);

  /** A field is named by its id. */
  const tell = (field: string, trouble?: Trouble) => setTroubles((all) => ({ ...all, [field]: trouble }));
  const describe = (field: string) => ({
    "aria-invalid": !!troubles[field],
    "aria-describedby": `${field}-error`,
  });

  type Work = () => Promise<{ error: string } | { ok: true }>;
  /** For a form's button: a refusal moves focus to the field. */
  const submit = (field: string, work: Work, done: string, after?: () => void) => {
    tell(field);
    start(async () => {
      const result = await work().catch(() => ({ error: NOT_SAVED }));
      if ("error" in result) {
        tell(field, result);
        return setRefused({ field });
      }
      toast(done);
      after?.();
    });
  };
  /** For a change that saves on its own. They may be somewhere else by the time it fails, so focus stays put. */
  const autosave = (field: string, work: Work, done: string) => {
    tell(field);
    start(async () => {
      const result = await work().catch(() => ({ error: NOT_SAVED }));
      if (!("error" in result)) return toast(done);
      const again = [NOT_SAVED, SLOW_DOWN].includes(result.error);
      tell(field, { error: result.error, retry: again ? () => autosave(field, work, done) : undefined });
    });
  };

  const appearance = (field: "theme" | "motion", nextTheme: Theme, nextReduce: boolean | null) => {
    setTheme(nextTheme);
    setReduce(nextReduce);
    applyAppearance(nextTheme, nextReduce);
    // Both are saved together, so this covers an earlier one that failed.
    tell("theme");
    tell("motion");
    autosave(field, () => saveAppearance({ theme: nextTheme, reduceMotion: nextReduce }), "Saved.");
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
            submit(
              "nickname",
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
              {...describe("nickname")}
              id="nickname"
              name="nickname"
              defaultValue={props.nickname}
              onChange={() => tell("nickname")}
              minLength={2}
              maxLength={24}
              required
              autoComplete="off"
              className="field"
            />
          </label>
          <Problem field="nickname" trouble={troubles.nickname} />
          <label className="mt-5 flex items-start gap-3">
            <input
              name="visible"
              type="checkbox"
              defaultChecked={props.visible}
              className="mt-0.5 size-5 accent-(--accent)"
            />
            <span>
              <span className="block font-semibold">Show me on leaderboards and in Community</span>
              <span className="text-muted block">Your comments and groups still show your nickname.</span>
            </span>
          </label>
          <button className="btn mt-6" disabled={pending}>
            Save profile
          </button>
        </form>
      </Section>

      <Section id="password-section" title="Password">
        <ChangePassword />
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
                  <span>
                    Next test<span className="sr-only"> for {c.title}</span>
                  </span>
                  <input
                    {...describe(`date-${c.id}`)}
                    id={`date-${c.id}`}
                    type="date"
                    min={props.today}
                    defaultValue={c.testDate ?? ""}
                    className="field text-text w-auto"
                    // Typing a year passes through 0002, 0020, and 0202, so a past date waits until they leave the field.
                    onChange={({ target }) => {
                      if (target.validity.rangeUnderflow) return;
                      const testDate = target.value || null;
                      autosave(
                        `date-${c.id}`,
                        () => setCourse({ course: c.id, on: true, testDate }),
                        "Test date saved.",
                      );
                    }}
                    onBlur={({ target }) =>
                      target.validity.rangeUnderflow && tell(`date-${c.id}`, { error: PAST_DATE })
                    }
                  />
                </label>
                <button
                  id={`remove-${c.id}`}
                  type="button"
                  className="btn btn-quiet"
                  aria-label={`Remove ${c.title}`}
                  aria-describedby={`remove-${c.id}-error`}
                  onClick={() =>
                    submit(
                      `remove-${c.id}`,
                      () => setCourse({ course: c.id, on: false }),
                      "Removed. Your progress is kept.",
                    )
                  }
                >
                  Remove
                </button>
                <Problem field={`date-${c.id}`} trouble={troubles[`date-${c.id}`]} />
                <Problem field={`remove-${c.id}`} trouble={troubles[`remove-${c.id}`]} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="appearance" title="Appearance">
        <fieldset role="radiogroup" aria-labelledby="theme-title" {...describe("theme")}>
          <legend id="theme-title" className="mb-2 font-semibold">
            Theme
          </legend>
          <div className="flex flex-wrap gap-2">
            {(["light", "dark", "system"] as const).map((t) => (
              <label
                key={t}
                className="rounded-btn has-checked:border-accent has-focus-visible:outline-accent flex min-h-11 items-center gap-2 border px-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  id={theme === t ? "theme" : undefined}
                  type="radio"
                  name="theme"
                  checked={theme === t}
                  onChange={() => appearance("theme", t, reduce)}
                  className="accent-(--accent)"
                />
                {t === "system" ? "System" : t === "light" ? "Light" : "Dark"}
              </label>
            ))}
          </div>
        </fieldset>
        <Problem field="theme" trouble={troubles.theme} />
        <label className="mt-5 block max-w-sm">
          <span className="mb-1.5 block font-semibold">Motion</span>
          <select
            {...describe("motion")}
            id="motion"
            className="field"
            value={reduce === null ? "system" : reduce ? "reduce" : "full"}
            onChange={(e) =>
              appearance("motion", theme, e.target.value === "system" ? null : e.target.value === "reduce")
            }
          >
            <option value="system">Same as my device</option>
            <option value="reduce">Reduce motion</option>
            <option value="full">Allow motion</option>
          </select>
        </label>
        <Problem field="motion" trouble={troubles.motion} />
      </Section>

      <Section id="feedback" title="Feedback">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(
              "message",
              () => sendFeedback(feedback),
              "Thanks for the feedback.",
              () => {
                setFeedback("");
                setSupport(needsSupport(feedback));
              },
            );
          }}
        >
          <label className="block">
            <span className="mb-1.5 block font-semibold">Idea or question</span>
            <textarea
              {...describe("message")}
              id="message"
              value={feedback}
              onChange={(e) => {
                setFeedback(e.target.value);
                tell("message");
              }}
              required
              maxLength={1000}
              rows={4}
              className="field"
            />
          </label>
          <Problem field="message" trouble={troubles.message} />
          <div className="mt-3 flex items-center justify-between">
            <button className="btn" disabled={pending || !feedback.trim()}>
              Send feedback
            </button>
            <span className="num text-13 text-muted">{feedback.length}/1000</span>
          </div>
        </form>
        <div role="alert" className="mt-4 empty:hidden">
          {support && <SupportPanel report />}
        </div>
        <p className="text-muted mt-4">
          <Link href="/courses#request" className="link">
            Request a course
          </Link>
        </p>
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
              tell("confirm");
              tell(DELETE_PASSWORD);
              setDeleting(true);
            }}
          >
            Delete my account
          </button>
        </div>
        <Dialog open={deleting} onClose={() => setDeleting(false)} title="Delete your account?">
          <form
            onReset={(e) => e.preventDefault()}
            action={(form) =>
              start(async () => {
                const result = await deleteAccount(
                  String(form.get("confirm")),
                  String(form.get(DELETE_PASSWORD)),
                ).catch((problem) => {
                  try {
                    unstable_rethrow(problem);
                  } catch (redirect) {
                    clearDrafts(); // Deleting ends in a redirect, which arrives here as an error.
                    throw redirect;
                  }
                  return { error: NOT_SAVED, field: undefined };
                });
                if (!result?.error) return;
                const field = result.field ? DELETE_PASSWORD : "confirm";
                tell(field === "confirm" ? DELETE_PASSWORD : "confirm");
                tell(field, { error: result.error });
                setRefused({ field });
              })
            }
          >
            <p>
              This erases your sign-in account, nickname, courses, progress, XP, study time, group
              memberships, votes, reports, feedback, and class requests. It can&apos;t be undone.
            </p>
            <p className="mt-3">
              Comments you posted stay, shown as &quot;Deleted user.&quot;{" "}
              <Link href="/privacy#deleting" className="link">
                A few other things stay
              </Link>{" "}
              too.
            </p>
            <label className="mt-4 block">
              <span className="mb-1.5 block font-semibold">Type DELETE to confirm</span>
              <input
                {...describe("confirm")}
                id="confirm"
                name="confirm"
                autoComplete="off"
                required
                className="field"
              />
            </label>
            <Problem field="confirm" trouble={troubles.confirm} />
            <PasswordField
              name={DELETE_PASSWORD}
              label="Your password"
              autoComplete="current-password"
              error={troubles[DELETE_PASSWORD]?.error}
            />
            <button className="btn btn-danger mt-5 w-full" disabled={pending}>
              {pending ? "Deleting" : "Delete my account"}
            </button>
          </form>
        </Dialog>
      </Section>

      <Section id="sign-out" title="Sign out">
        <p className="text-muted">
          You stay signed in on this device until you sign out. Signing out everywhere can take up to an hour
          to reach your other devices.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <form action={signOut} onSubmit={clearDrafts}>
            <button className="btn">Sign out (this device)</button>
          </form>
          <form action={signOutEverywhere} onSubmit={clearDrafts}>
            <button className="btn">Sign out everywhere</button>
          </form>
        </div>
      </Section>

      <Section id="about" title="About">
        <ul className="flex flex-wrap gap-x-6">
          {ABOUT_LINKS.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="link inline-flex min-h-11 items-center">
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-13 text-muted mt-2">{NOT_AFFILIATED}</p>
      </Section>
    </div>
  );
}
