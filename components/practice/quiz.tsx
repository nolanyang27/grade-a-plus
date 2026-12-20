"use client";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { answerQuestion, finishQuiz, selfScore } from "@/app/actions/practice";
import { RichText } from "@/components/learn/prose";
import { StudyTimer } from "@/components/learn/study-timer";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { plural } from "@/lib/format";
import { LEVEL_LABEL } from "@/lib/learning/mastery";
import { levelChange } from "@/lib/practice/summary";
import type { Answer, Feedback, PublicQuestion, QuizView, Results } from "@/lib/practice/types";
import { forgetDrafts, useDraft } from "./draft";
import { Answered, letter, ModelAnswer, Stimulus, WrittenAnswer } from "./question";
import { ResultsScreen } from "./results";
import { isControl, isTyping, send, type Problem } from "./send";
import { SignInLink } from "./sign-in-link";
import { StarButton, useStars } from "./star";

type Props = {
  view: QuizView;
  back: { href: string; label: string };
  again: string | null;
  timer: boolean;
  /** Unit pages count study time themselves. The challenge and Review need it here. */
  countTime: boolean;
};

function Clock({ from }: { from: number }) {
  const [seconds, setSeconds] = useState(from);
  useEffect(() => {
    const opened = performance.now();
    const tick = setInterval(() => setSeconds(from + Math.floor((performance.now() - opened) / 1000)), 1000);
    return () => clearInterval(tick);
  }, [from]);
  return (
    <span role="timer" aria-label="Time" className="num">
      {clock(seconds)}
    </span>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Counts down, and calls `onEnd` once when it reaches zero. */
function Countdown({ from, onEnd }: { from: number; onEnd: () => void }) {
  const [left, setLeft] = useState(from);
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    // The clock on the wall, not performance.now, which stops while a laptop sleeps.
    const until = Date.now() + from * 1000;
    const tick = () => {
      const now = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(now);
      if (now > 0) return;
      clearInterval(timer);
      end();
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [from]);
  return (
    <span role="timer" aria-label="Time left" className={`num ${left <= 60 ? "text-danger" : "text-text"}`}>
      {clock(left)}
    </span>
  );
}

function verdict(f: Feedback): string {
  if (f.kind === "frq")
    return `You gave yourself ${f.points.filter(Boolean).length} of ${plural(f.points.length, "point")}.`;
  if (!f.correct)
    return f.kind === "mcq"
      ? `Not quite. The answer is ${letter(f.answer)}.`
      : `Not quite. The answer is ${f.value}.`;
  const xp = f.xp > 0 ? ` +${f.xp} XP` : "";
  return `Correct.${xp}${f.capped ? " You've reached today's XP limit. Practice still counts for mastery and study time." : ""}`;
}

const HINT = {
  mcq: "",
  numeric: "",
  frq: "Write your answer, then score it with the guide.",
};

export function Quiz({ view: loaded, back, again, timer, countTime }: Props) {
  // The server sends fresh props after every save. This screen already has that news, so it keeps its own copy.
  const [view, setView] = useState(loaded);
  const [results, setResults] = useState<{ value: Results; fresh: boolean } | null>(
    loaded.results && { value: loaded.results, fresh: false },
  );
  const [index, setIndex] = useState(() => {
    const next = loaded.items.findIndex((q) => !loaded.answers[q.id]);
    return next < 0 ? loaded.items.length - 1 : next;
  });
  const [choice, setChoice] = useState<number | null>(null);
  const [points, setPoints] = useState<boolean[]>([]);
  const [problem, setProblem] = useState<(Problem & { over?: true; closed?: true }) | null>(null);
  const [waiting, setWaiting] = useState(false);
  // Not a transition: that would stay pending until the refreshed page arrives, and swallow a quick next key.
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const stars = useStars("question", loaded.starred);
  const prompt = useRef<HTMLHeadingElement>(null);
  const status = useRef<HTMLParagraphElement>(null);

  const q = view.items[index]!;
  const [typed, setTyped] = useDraft(view.id, q.id);
  const f = view.answers[q.id];
  const guide = view.guides[q.id];
  const last = index === view.items.length - 1;
  const ready = f || guide || (q.kind === "mcq" ? choice !== null : typed.trim() !== "");
  const action = f
    ? last
      ? "See results"
      : "Next"
    : guide
      ? `Save ${guide.rubric.filter((_, i) => points[i]).length} of ${plural(guide.rubric.length, "point")}`
      : q.kind === "frq"
        ? "See the scoring guide"
        : "Submit";

  useEffect(() => {
    // Skips past the unit header to the question, and tells screen readers where they are.
    prompt.current?.focus({ preventScroll: true });
    prompt.current?.closest("section")?.scrollIntoView({ block: "start" });
  }, [index]);
  const answered = !!f;
  const guided = !!guide;
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current && (answered || guided)) status.current?.focus();
    moved.current = true;
  }, [answered, guided]);

  const over = !!results || !!problem?.over;
  useEffect(() => forgetDrafts(view, over), [view, over]);

  const next = () => {
    moved.current = false;
    setChoice(null);
    setPoints([]);
    setProblem(null);
    setIndex(index + 1);
  };
  const go = async () => {
    if (pending || !ready || problem?.over) return;
    if (f && !last) return next();
    setPending(true);
    await save();
    setPending(false);
  };
  const finish = async () => {
    const done = await send(
      () => finishQuiz(view.id),
      () => setWaiting(true),
    );
    setWaiting(false);
    if ("error" in done) return setProblem(done);
    setResults({ value: done.results, fresh: true });
    scrollTo({ top: 0 });
    const up = done.results.levels.filter((l) => levelChange(l.from, l.to).up);
    if (up.length === 1) toast(`${up[0]!.topic.replace(/^\S+ /, "")} is now ${LEVEL_LABEL[up[0]!.to]}.`);
    else if (up.length) toast(`${up.length} topics moved up a level.`);
  };
  const timeUp = async () => {
    setPending(true);
    await finish();
    setPending(false);
  };
  const save = async () => {
    setProblem(null);
    const onWait = () => setWaiting(true);
    if (f) return finish();
    const ids = { session: view.id, question: q.id };
    const answer: Answer =
      q.kind === "mcq" ? { choice: choice! } : q.kind === "numeric" ? { value: typed } : { text: typed };
    const result = guide
      ? await send(() => selfScore({ ...ids, points: guide.rubric.map((_, i) => !!points[i]) }), onWait)
      : await send(() => answerQuestion({ ...ids, answer }), onWait);
    setWaiting(false);
    if ("error" in result) return setProblem(result);
    setView((v) =>
      "guide" in result
        ? { ...v, guides: { ...v.guides, [q.id]: result.guide } }
        : { ...v, answers: { ...v.answers, [q.id]: result.feedback } },
    );
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (results || e.repeat || isTyping(e)) return;
    const picked = /^[1-4]$/.test(e.key) ? Number(e.key) - 1 : "abcd".indexOf(e.key.toLowerCase());
    // A self-score can't be changed later, so only the button saves it. Arrow keys move on but never finish.
    if (e.key === "Enter" && !isControl(e) && !(guide && !f)) void go();
    else if (e.key === "ArrowRight" && f && !last && !pending) next();
    else if (q.kind === "mcq" && !f && !pending && e.key.length === 1 && picked >= 0) setChoice(picked);
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    addEventListener("keydown", listen);
    return () => removeEventListener("keydown", listen);
  }, []);

  if (results)
    return (
      <ResultsScreen
        view={view}
        results={results.value}
        fresh={results.fresh}
        back={back}
        again={again}
        stars={stars}
      />
    );

  return (
    <section aria-label={view.title} className="scroll-mt-(--below-header)">
      {countTime && <StudyTimer unit={q.unit} />}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-15 text-muted min-w-0 font-normal">{view.title}</h1>
        <div className="text-muted flex shrink-0 items-center gap-4">
          <span>
            <span className="num text-text">{index + 1}</span> of{" "}
            <span className="num text-text">{view.items.length}</span>
          </span>
          {timer && <Clock from={loaded.elapsed} />}
          {loaded.left !== null && <Countdown from={loaded.left} onEnd={() => void timeUp()} />}
          <StarButton on={stars.has(q.id)} onClick={() => stars.toggle(q.id)} className="-ml-2 sm:-mr-2" />
        </div>
      </div>
      <div className="mt-2">
        <Progress value={((index + (f ? 1 : 0)) / view.items.length) * 100} label="Quiz progress" />
      </div>

      <form
        key={q.id}
        className="enter mt-8"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        {q.stimulus && <Stimulus value={q.stimulus} />}
        <h2 ref={prompt} id="prompt" tabIndex={-1} className="text-20 outline-none">
          <RichText value={q.prompt} />
        </h2>
        <div aria-live="polite" className="mt-2 mb-5 min-h-6">
          <p
            ref={status}
            tabIndex={-1}
            className={`scroll-mt-(--below-header) outline-none ${f ? `font-semibold ${f.kind === "frq" ? "" : f.correct ? "text-accent" : "text-danger"}` : "text-muted"}`}
          >
            {f ? verdict(f) : guide ? "Check off each point your answer earns." : HINT[q.kind]}
          </p>
        </div>

        {f ? (
          <Answered q={q} f={f} />
        ) : guide ? (
          <div className="space-y-5">
            <WrittenAnswer text={guide.text} />
            <fieldset className="divide-y border-y">
              <legend className="sr-only">Scoring guide</legend>
              {guide.rubric.map((point, i) => (
                <label key={i} className="flex min-h-11 items-start gap-3 py-3">
                  <input
                    type="checkbox"
                    checked={!!points[i]}
                    onChange={(e) => setPoints(Object.assign([...points], { [i]: e.target.checked }))}
                    // Enter on a checkbox would submit the form.
                    onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                    className="accent-accent size-5 shrink-0"
                  />
                  <span>
                    <RichText value={point} />
                  </span>
                </label>
              ))}
            </fieldset>
            <ModelAnswer value={guide.explanation} />
          </div>
        ) : (
          <AnswerInput
            q={q}
            choice={choice}
            typed={typed}
            disabled={pending}
            onChoice={setChoice}
            onType={setTyped}
          />
        )}

        {problem && (
          <div role="alert" className="mt-4">
            <p className="text-danger">{problem.error}</p>
            <div className="mt-3 flex flex-wrap gap-3 empty:hidden">
              {problem.signedOut && <SignInLink />}
              {problem.closed && Object.keys(view.answers).length > 0 && (
                <button type="button" className="btn" onClick={() => location.reload()}>
                  See what you answered
                </button>
              )}
              {problem.over && again && (
                <Link href={again} className="btn btn-primary">
                  Start a new quiz
                </Link>
              )}
            </div>
          </div>
        )}
        {!problem?.over && (
          <button disabled={pending || !ready} className="btn btn-primary mt-6 w-full sm:w-auto sm:min-w-36">
            {waiting ? "Waiting for a connection" : pending ? (f ? "Adding it up" : "Checking") : action}
          </button>
        )}
      </form>
    </section>
  );
}

function AnswerInput({
  q,
  choice,
  typed,
  disabled,
  onChoice,
  onType,
}: {
  q: PublicQuestion;
  choice: number | null;
  typed: string;
  disabled: boolean;
  onChoice: (i: number) => void;
  onType: (text: string) => void;
}) {
  if (q.kind === "frq")
    return (
      <textarea
        aria-labelledby="prompt"
        rows={8}
        maxLength={10_000}
        value={typed}
        readOnly={disabled}
        onChange={(e) => onType(e.target.value)}
        className="field"
      />
    );
  if (q.kind === "numeric")
    return (
      <div className="flex items-center gap-3">
        <input
          aria-labelledby="prompt"
          aria-describedby={q.unitHint && "unit"}
          inputMode="decimal"
          autoComplete="off"
          maxLength={40}
          value={typed}
          readOnly={disabled}
          onChange={(e) => onType(e.target.value)}
          className="field num max-w-48"
        />
        {q.unitHint && <span id="unit">{q.unitHint}</span>}
      </div>
    );
  return (
    <div role="radiogroup" aria-labelledby="prompt" className="space-y-2">
      {q.choices?.map((text, i) => (
        <label
          key={i}
          className="rounded-card hover:bg-surface has-checked:border-text has-checked:bg-surface has-focus-visible:outline-accent grid min-h-12 grid-cols-[20px_1fr] items-center gap-x-3 border px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
        >
          <input
            type="radio"
            name="choice"
            value={i}
            checked={choice === i}
            disabled={disabled}
            onChange={() => onChoice(i)}
            className="sr-only"
          />
          <span aria-hidden className={`num ${choice === i ? "font-semibold" : "text-muted"}`}>
            {letter(i)}
          </span>
          <span>
            <RichText value={text} />
          </span>
        </label>
      ))}
    </div>
  );
}
