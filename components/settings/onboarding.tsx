"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { checkNickname, finishOnboarding } from "@/app/actions/account";
import { NOT_SAVED } from "@/lib/messages";

type Props = {
  nickname: string;
  courses: { id: string; title: string; level: string }[];
  today: string;
  /** The page they asked for before setup. */
  next: string;
};

export function Onboarding({ nickname: initial, courses, today, next }: Props) {
  const [step, setStep] = useState(1);
  const [nickname, setNickname] = useState(initial);
  const [visible, setVisible] = useState(true);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const nicknameField = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const chosen = courses.filter((c) => c.id in picked);
  const last = step === 3 || (step === 2 && !chosen.length);

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step]);
  // After the one above, so a refused nickname ends with focus on its field.
  useEffect(() => {
    if (error && step === 1) nicknameField.current?.focus();
  }, [error, step]);

  const go = (to: number) => {
    moved.current = true;
    setError("");
    setStep(to);
  };
  const leaveNickname = () =>
    start(async () => {
      const result = await checkNickname(nickname).catch(() => ({ error: NOT_SAVED }));
      if (result?.error) setError(result.error);
      else go(2);
    });
  const finish = () =>
    start(async () => {
      const result = await finishOnboarding({
        nickname,
        visible,
        courses: chosen.map((c) => ({ id: c.id, testDate: picked[c.id] || null })),
      }).catch(() => ({ error: NOT_SAVED }));
      if (result?.error) {
        setError(result.error);
        if (/name|letters/i.test(result.error)) setStep(1);
      } else router.replace(next);
    });

  return (
    <form
      className="mt-12"
      // Pressed before the page is ready, "get" would drop the page they asked for from the address.
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (step === 1) leaveNickname();
        else if (last) finish();
        else go(step + 1);
      }}
    >
      <p className="text-13 text-muted">
        Step {step} of {courses.length ? 3 : 2}
      </p>
      <h1 ref={heading} tabIndex={-1} className="text-28 mt-1 outline-none">
        {step === 1 ? "Pick a nickname" : step === 2 ? "Your courses" : "Next test dates"}
      </h1>
      {step === 1 && (
        <>
          <label className="mt-6 block">
            <span className="mb-1.5 block font-semibold">Nickname</span>
            <input
              ref={nicknameField}
              className="field"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                setError("");
              }}
              minLength={2}
              maxLength={24}
              required
              autoComplete="off"
              aria-invalid={!!error}
              aria-describedby="nickname-help setup-error"
            />
            <span id="nickname-help" className="text-muted mt-2 block">
              This is the only name other students see.
            </span>
          </label>
          <label className="mt-6 flex min-h-11 items-start gap-3">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-(--accent)"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
            />
            <span>
              <span className="block font-semibold">Show me on leaderboards and in Community</span>
              <span className="text-muted block">
                Turn this off to study privately. You can change it in Settings.
              </span>
            </span>
          </label>
        </>
      )}
      {step === 2 &&
        (courses.length ? (
          <fieldset className="mt-6 space-y-2">
            <legend className="text-muted mb-3">Pick the ones you&apos;re taking.</legend>
            {courses.map((c) => (
              <label
                key={c.id}
                className="rounded-card has-checked:border-accent flex min-h-14 items-center gap-3 border px-4"
              >
                <input
                  type="checkbox"
                  className="size-5 accent-(--accent)"
                  checked={c.id in picked}
                  onChange={(e) =>
                    setPicked((p) =>
                      e.target.checked
                        ? { ...p, [c.id]: "" }
                        : Object.fromEntries(Object.entries(p).filter(([k]) => k !== c.id)),
                    )
                  }
                />
                <span className="font-semibold">{c.title}</span>
                <span className="text-13 text-muted ml-auto">{c.level}</span>
              </label>
            ))}
            <p className="text-muted pt-2">
              Don&apos;t see one? Ask for it on the Courses page once you&apos;re set up.
            </p>
          </fieldset>
        ) : (
          <p className="text-muted mt-6">
            No courses yet. They&apos;re on the way. Add yours on the Courses page once they&apos;re ready.
          </p>
        ))}
      {step === 3 && (
        <div className="mt-6 space-y-5">
          <p className="text-muted">Optional. We use these to plan what you study each day.</p>
          {chosen.map((c) => (
            <label key={c.id} className="block">
              <span className="mb-1.5 block font-semibold">{c.title}</span>
              <input
                type="date"
                min={today}
                className="field"
                value={picked[c.id]}
                onChange={(e) => setPicked((p) => ({ ...p, [c.id]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      )}
      {error && (
        <p id="setup-error" role="alert" className="text-danger mt-4">
          {error}
        </p>
      )}
      <div className="mt-10 flex gap-3">
        {step > 1 && (
          <button type="button" className="btn" onClick={() => go(step - 1)}>
            Back
          </button>
        )}
        <button className="btn btn-primary flex-1" aria-disabled={pending}>
          {pending
            ? step === 1
              ? "One moment"
              : "Saving"
            : !last
              ? "Next"
              : step === 2
                ? "Skip for now"
                : "Start studying"}
        </button>
      </div>
    </form>
  );
}
