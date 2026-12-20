// Shapes the build produces. Types only, so client components can import this file safely.
import type { z } from "zod";
import type { Exam } from "@/lib/learning/exam";
import type { CheatSheetFile, CourseFile, QuestionInput, Source, Status, TopicFile, UnitFile } from "./schema";

/** Text with math: plain strings mixed with ready-made MathML from the build. */
export type Rich = string | (string | { math: string })[];

/** A title, step, or line in a graphic: text and source numbers, nothing else. */
export type Line = ({ t: "text"; v: string } | { t: "cite"; n: number })[];
export type Chart = {
  t: "chart";
  kind: "bar" | "line";
  title: Line;
  unit?: string;
  alt: string;
  /** What the rows are, then the name of each column of numbers. */
  columns: string[];
  /** `text` is the number as it was written, with its commas and signs. */
  rows: { label: string; values: { text: string; n: number }[] }[];
  note?: Line;
};
export type Flow = { t: "flow"; title: Line; steps: Line[]; note?: Line };

export type Node =
  | { t: "text"; v: string }
  | { t: "p" | "h2" | "h3" | "ul" | "ol" | "li" | "strong" | "em" | "table" | "tr" | "th" | "td" | "code"; c: Node[] }
  | { t: "br" }
  | { t: "example" | "difference" | "teacher"; title?: string; c: Node[] }
  | { t: "check"; q: Rich; a: Rich }
  | { t: "term"; id: string; c: Node[] }
  | { t: "figure"; src: string; alt: string; caption?: string; credit: string; license: string; width: number; height: number }
  | Chart
  | Flow
  | { t: "math"; html: string }
  | { t: "cite"; n: number };

export type Topic = Omit<z.infer<typeof TopicFile>, "id"> & { id: string; slug: string; body: Node[]; plain: string };
export type Term = {
  id: string;
  slug: string;
  term: string;
  definition: string;
  whyItMatters: string;
  topicId: string;
  mustKnow: boolean;
  kind: string;
  aliases: string[];
};
export type Card = { id: string; front: Rich; back: Rich; topicId: string; mustKnow: boolean; isTerm: boolean };
export type Question = Omit<QuestionInput, "topic" | "prompt" | "choices" | "explanation" | "terms"> & {
  topicId: string;
  prompt: Rich;
  choices?: { id: "A" | "B" | "C" | "D"; text: Rich; explanation: Rich }[];
  explanation?: Rich;
};
export type Unit = Omit<z.infer<typeof UnitFile>, "id" | "topics" | "timeline" | "processes" | "formulas"> & {
  id: string;
  slug: string;
  courseId: string;
  topics: Topic[];
  terms: Term[];
  cards: Card[];
  questions: Question[];
  cheatSheet?: Pick<z.infer<typeof CheatSheetFile>, "thesis" | "columns" | "changes" | "sections" | "status">;
  timeline: { id: string; date: string; label: string; topicId: string; sort: number }[];
  processes: { id: string; title: string; steps: string[]; topicId: string }[];
  formulas: { id: string; name: string; html: string; note?: string; topicId: string }[];
};
export type Course = Omit<z.infer<typeof CourseFile>, "units" | "exam"> & { units: Unit[]; exam?: Exam; isFixture: boolean };
export type { Source, Status };
