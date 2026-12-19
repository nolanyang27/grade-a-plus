"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startQuiz } from "@/app/actions/practice";
import { plural } from "@/lib/format";
import type { StartInput } from "@/lib/practice/types";
import { send, type Problem } from "./send";
import { SignInLink } from "./sign-in-link";

/** Shown before every quiz: how long it is, what it does, and one button. */
export function StartCard({
  title,
  questions,
  minutes,
  effect,
  input,
  back,
}: {
  title: string;
  questions: number;
  minutes: number;
  effect: string;
  input: StartInput;
  back: { href: string; label: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [timer, setTimer] = useState(false);
  // The room below keeps the footer from jumping up when this replaces a longer page.
  return (
    <div className="min-h-[80dvh] md:min-h-[50dvh]">
      <div className="rounded-card mx-auto max-w-lg border p-6">
        <h1 className="text-20">{title}</h1>
        <p className="mt-2">
          {plural(questions, "question")}, about {plural(minutes, "minute")}
        </p>
        <p className="text-muted mt-2">{effect}</p>
        {input.kind === "unit_test" && (
          <label className="mt-3 flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={timer}
              onChange={(e) => setTimer(e.target.checked)}
              className="accent-accent size-5"
            />
            Show a timer
          </label>
        )}
        {problem && (
          <div role="alert" className="mt-4 space-y-3">
            <p className="text-danger">{problem.error}</p>
            {problem.signedOut && <SignInLink />}
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={pending}
            className="btn btn-primary min-w-28"
            onClick={() =>
              start(async () => {
                setProblem(null);
                const result = await send(() =>
                  startQuiz(input.kind === "unit_test" ? { ...input, timer } : input),
                );
                if ("error" in result) setProblem(result);
                else router.push(result.href);
              })
            }
          >
            {pending ? "Starting" : "Start"}
          </button>
          <Link href={back.href} className="btn btn-quiet">
            {back.label}
          </Link>
        </div>
      </div>
    </div>
  );
}
