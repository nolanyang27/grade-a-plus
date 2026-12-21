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

export type Topic = Omit<z.infer<typeof TopicFile>, "id" | "points"> & { points?: Rich[]; id: string; slug: string; body: Node[]; plain: string };
export type Term = {
  id: string;
  slug: string;
  term: string;
  definition: Rich;
  whyItMatters: Rich;
  topicId: string;
  mustKnow: boolean;
  kind: string;
  aliases: string[];
};
export type Card = { id: string; front: Rich; back: Rich; topicId: string; mustKnow: boolean; isTerm: boolean };
export type Question = Omit<QuestionInput, "topic" | "prompt" | "choices" | "explanation" | "rubric" | "terms"> & {
  topicId: string;
  prompt: Rich;
  choices?: { id: "A" | "B" | "C" | "D"; text: Rich; explanation: Rich }[];
  explanation?: Rich;
  rubric?: { point: Rich }[];
};
export type Unit = Omit<z.infer<typeof UnitFile>, "id" | "topics" | "bigPicture" | "timeline" | "processes" | "formulas"> & {
  id: string;
  slug: string;
  courseId: string;
  bigPicture: { title: string; body: Rich }[];
  topics: Topic[];
  terms: Term[];
  cards: Card[];
  questions: Question[];
  cheatSheet?: Pick<z.infer<typeof CheatSheetFile>, "rows" | "columns" | "status"> & {
    thesis: Rich;
    changes: [Rich, Rich, Rich][];
    sections: { title: string; points: Rich[] }[];
  };
  timeline: { id: string; date: string; label: string; topicId: string; sort: number }[];
  processes: { id: string; title: string; steps: string[]; topicId: string }[];
  formulas: { id: string; name: string; html: string; note?: Rich; topicId: string }[];
};
export type Course = Omit<z.infer<typeof CourseFile>, "units" | "exam"> & {
  units: Unit[];
  exam?: Exam;
  isFixture: boolean;
  /** The picture and its smaller copies, as an img srcset. Written by content:build. */
  imageSet?: string;
};
export type { Source, Status };
