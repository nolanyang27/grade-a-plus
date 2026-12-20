"use client";
import { ChevronRight } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { answerDaily } from "@/app/actions/practice";
import { RichText } from "@/components/learn/prose";
import { Choices, verdict } from "@/components/practice/choices";
import { send, type Problem } from "@/components/practice/send";
import { SignInLink } from "@/components/practice/sign-in-link";
import type { DailyView } from "@/lib/practice/daily";

/** Only needed after answering, so the dashboard loads without it. */
const Answered = lazy(() => import("@/components/practice/question").then((m) => ({ default: m.Answered })));

/** Answered right here, once. Coming back later that day shows how it went, with the explanation folded away. */
export function DailyQuestion({ view, xp }: { view: DailyView; xp: number }) {
  const { question: q, course } = view;
  const [feedback, setFeedback] = useState(view.feedback);
  const [choice, setChoice] = useState<number | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [checking, setChecking] = useState<"" | "Checking" | "Waiting for a connection">("");
  const result = useRef<HTMLParagraphElement>(null);
  // Open after answering here, even once the page reloads its data. Folded when they come back.
  const [unfold] = useState(!view.feedback);
  const justAnswered = useRef(false);

  useEffect(() => {
    if (justAnswered.current) result.current?.focus();
  }, [feedback]);

  const submit = async () => {
    if (choice === null || checking) return;
    setProblem(null);
    setChecking("Checking");
    const answer = await send(
      () => answerDaily({ question: q.id, choice }),
      () => setChecking("Waiting for a connection"),
    );
    setChecking("");
    if ("error" in answer) return setProblem(answer);
    justAnswered.current = true;
    setFeedback(answer.feedback);
  };

  return (
    <section aria-labelledby="daily" className="rounded-card mt-6 border p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="daily" className="text-20">
          Question of the day
        </h2>
        <p className="text-muted">{feedback ? "New tomorrow" : `${xp} XP`}</p>
      </div>
      <p className="text-13 text-muted mt-3">{course}</p>
      <p id="daily-prompt" className="text-17 mt-1">
        <RichText value={q.prompt} />
      </p>
      {feedback ? (
        <>
          <p
            ref={result}
            tabIndex={-1}
            className={`mt-3 font-semibold outline-none ${feedback.correct ? "text-accent" : "text-danger"}`}
          >
            {verdict(feedback)}
          </p>
          <details open={unfold} className="group mt-1">
            <summary className="text-muted hover:text-text flex min-h-11 cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden">
              Explanation
              <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="group-open:rotate-90" />
            </summary>
            <div className="mt-2">
              <Suspense>
                <Answered q={q} f={feedback} brief />
              </Suspense>
            </div>
          </details>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Choices
            labelledBy="daily-prompt"
            choices={q.choices ?? []}
            choice={choice}
            disabled={!!checking}
            onChoice={setChoice}
            className="mt-4 grid gap-2 sm:grid-cols-2"
          />
          {problem && (
            <div role="alert" className="mt-4 space-y-3">
              <p className="text-danger">{problem.error}</p>
              {problem.signedOut && <SignInLink />}
            </div>
          )}
          <button
            disabled={choice === null || !!checking}
            className="btn btn-primary mt-4 w-full sm:w-auto sm:min-w-36"
          >
            {checking || "Submit"}
          </button>
        </form>
      )}
    </section>
  );
}
