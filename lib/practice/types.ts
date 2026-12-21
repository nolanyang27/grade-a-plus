// Shapes the browser receives. Types only, so client components can import this file.
import type { Rich } from "@/lib/content/types";
import type { Level } from "@/lib/learning/mastery";

export type QuizKind =
  "topic_quiz" | "unit_test" | "course_challenge" | "mistakes" | "ultra" | "weekly" | "starred" | "daily";

/** A question as the student first sees it: no answer, tolerance, rubric, explanation, skill, topic, or source list. */
export type PublicQuestion = {
  id: string;
  unit: string;
  kind: "mcq" | "numeric" | "frq";
  prompt: Rich;
  /** In the order this student sees them. The original letters stay on the server. */
  choices?: Rich[];
  unitHint?: string;
  stimulus?: {
    type: "text" | "image" | "table";
    content: string;
    alt?: string;
    caption?: string;
    credit?: string;
    source: string;
  };
};

/** What a student sends back. `choice` is the position on their screen. */
export type Answer = { choice: number } | { value: string } | { text: string };

export type TopicLink = { label: string; href: string };
/** `topic` is missing for questions that belong to no topic, like the ones about the school. */
type Graded = { correct: boolean; xp: number; capped?: boolean; topic?: TopicLink };
/** Sent only after the question is answered. */
export type Feedback = Graded &
  (
    | { kind: "mcq"; chosen: number; answer: number; explanations: Rich[] }
    | { kind: "numeric"; given: string; value: string; explanation: Rich }
    | { kind: "frq"; text: string; points: boolean[]; rubric: Rich[]; explanation?: Rich }
  );
/** The scoring guide for a written answer. Sent once the student has handed the answer in. */
export type Guide = { text: string; rubric: Rich[]; explanation?: Rich };

export type LevelChange = { topic: string; from: Level; to: Level };
export type Results = {
  correct: number;
  total: number;
  xp: number;
  levels: LevelChange[];
};
export type QuizView = {
  id: string;
  kind: QuizKind;
  title: string;
  items: PublicQuestion[];
  answers: Record<string, Feedback>;
  guides: Record<string, Guide>;
  elapsed: number;
  /** Seconds left to answer. Only ultra hard mode runs out while they watch. */
  left: number | null;
  /** Questions here they've starred. */
  starred: string[];
  /** It ran out of time with questions left. Results cover what was answered, and no levels change. */
  closed: boolean;
  results: Results | null;
};
export type StartInput =
  | { kind: "topic_quiz"; topic: string }
  | { kind: "unit_test"; unit: string; timer?: boolean }
  | { kind: "course_challenge"; course: string }
  | { kind: "mistakes"; from: "unit" | "review"; course?: string; unit?: string }
  | { kind: "ultra"; unit: string }
  | { kind: "weekly"; course: string }
  | { kind: "starred" };
