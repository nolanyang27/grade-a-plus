import Link from "next/link";
import { z } from "zod";
import { Empty } from "@/components/ui/empty";
import type { User } from "@/lib/auth";
import { loadQuiz } from "@/lib/practice/session";
import type { QuizKind, QuizView } from "@/lib/practice/types";
import { Quiz } from "./quiz";

/** Ids look like "apush.u5.5-3", so the address of a topic, unit, or course is in the id. */
function links(kind: QuizKind, ref: string, onReview: boolean) {
  const [course, unit, topic] = ref.split(".");
  if (kind === "course_challenge" || kind === "mixed")
    return {
      again: `/c/${course}/${kind === "mixed" ? "mixed" : "challenge"}`,
      back: { href: `/c/${course}`, label: "Back to course" },
    };
  if (onReview) {
    const filter = ref === "all" ? "" : `&${unit ? "unit" : "course"}=${ref}`;
    return { again: `/review?start=mistakes${filter}`, back: { href: "/review", label: "Back to review" } };
  }
  const base = `/c/${course}/${unit}/practice`;
  const start = { topic_quiz: `topic=${topic}`, unit_test: "start=test", mistakes: "start=mistakes" }[kind];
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
  place: "unit" | "course" | "review";
}) {
  const quiz = z.uuid().safeParse(session).success ? await loadQuiz(user, session) : null;
  const home = { unit: "?", course: "?", review: "/review" }[place];
  if (!quiz)
    return (
      <Message href={home} action="Start a new quiz">
        We couldn&apos;t find that quiz.
      </Message>
    );
  const { ref, ...view } = quiz;
  const { again, back } = links(view.kind, ref, place === "review");
  if (!view.items.length)
    return (
      <Message href={again} action="Start a new quiz">
        We&apos;ve updated the questions in this quiz, so it can&apos;t be finished. Start a new quiz instead.
      </Message>
    );
  if (view.closed && !Object.keys(view.answers).length)
    return (
      <Message href={again} action="Start a new quiz">
        This quiz closed after a day, before you answered anything.
      </Message>
    );
  return (
    <div className="mx-auto max-w-[680px]">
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
