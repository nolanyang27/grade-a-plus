import Link from "next/link";
import { z } from "zod";
import { Empty } from "@/components/ui/empty";
import type { User } from "@/lib/auth";
import { loadQuiz } from "@/lib/practice/session";
import type { QuizKind, QuizView } from "@/lib/practice/types";
import { Quiz } from "./quiz";

type Links = { again: string | null; back: { href: string; label: string } };

/**
 * Ids look like "apush.u5.5-3", so the address of a topic, unit, or course is in the id. The weekly challenge and
 * the question of the day are one try, so there's no `again`.
 */
function links(kind: QuizKind, ref: string, onReview: boolean): Links {
  const review = { href: "/review", label: "Back to review" };
  if (kind === "weekly" || kind === "daily")
    return { again: null, back: { href: "/", label: "Back to dashboard" } };
  if (kind === "starred") return { again: "/review?start=starred", back: review };
  const [course, unit, topic] = ref.split(".");
  if (kind === "course_challenge")
    return { again: `/c/${course}/challenge`, back: { href: `/c/${course}`, label: "Back to course" } };
  if (onReview) {
    const filter = ref === "all" ? "" : `&${unit ? "unit" : "course"}=${ref}`;
    return { again: `/review?start=mistakes${filter}`, back: review };
  }
  const base = `/c/${course}/${unit}/practice`;
  const start = {
    topic_quiz: `topic=${topic}`,
    unit_test: "start=test",
    mistakes: "start=mistakes",
    ultra: "start=ultra",
  }[kind];
  return { again: `${base}?${start}`, back: { href: base, label: "Back to unit" } };
}

/** Loads a quiz by the id in the address. A refresh lands here too, so it always shows the same quiz. */
export async function QuizPage({
  user,
  session,
  timer = false,
  place,
}: {
  user: User;
  session: string;
  timer?: boolean;
  place: "unit" | "challenge" | "review" | "weekly";
}) {
  const quiz = z.uuid().safeParse(session).success ? await loadQuiz(user, session) : null;
  const home = { unit: "?", challenge: "?", review: "/review", weekly: "?" }[place];
  if (!quiz)
    return (
      <Message href={home} action="Start a new quiz">
        We couldn&apos;t find that quiz.
      </Message>
    );
  const { ref, ...view } = quiz;
  const { again, back } = links(view.kind, ref, place === "review");
  const fresh = again ? { href: again, action: "Start a new quiz" } : { href: back.href, action: back.label };
  if (!view.items.length)
    return (
      <Message {...fresh}>
        We&apos;ve updated the questions in this quiz, so it can&apos;t be finished.
      </Message>
    );
  if (view.closed && !Object.keys(view.answers).length)
    return (
      <Message {...fresh}>
        {view.kind === "ultra"
          ? "Time ran out before you answered anything."
          : view.kind === "weekly"
            ? "That week's challenge is over."
            : "This quiz closed after a day, before you answered anything."}
      </Message>
    );
  return (
    <div className="mx-auto max-w-4xl">
      <Quiz
        key={view.id}
        view={view satisfies QuizView}
        back={back}
        again={again}
        timer={timer}
        countTime={place !== "unit"}
      />
    </div>
  );
}

const Message = ({ href, action, children }: { href: string; action: string; children: React.ReactNode }) => (
  <>
    <h1 className="sr-only">Quiz</h1>
    <Empty
      action={
        <Link href={href} className="btn">
          {action}
        </Link>
      }
    >
      {children}
    </Empty>
  </>
);
