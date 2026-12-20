import type { Node, Rich, Term, Topic, Unit } from "./types";

/** `id` is the heading's address on the page. Underscores keep it apart from term ids, which can't have one. */
export type Section = {
  id: string;
  label: string;
  heading: Node[];
  kind: "notes" | Block["t"] | "check";
  nodes: Node[];
};
type Block = { t: keyof typeof LABELS; title?: string; c: Node[] };
const LABELS = {
  mistakes: "Common mistakes",
  example: "Worked example",
  difference: "Know the difference",
} as const;

const richText = (r: Rich): string =>
  typeof r === "string"
    ? r
    : r
        .map((p) =>
          typeof p === "string" ? p : (/<annotation[^>]*>(.*?)<\/annotation>/s.exec(p.math)?.[1] ?? ""),
        )
        .join("");
const textOf = (nodes: Node[]): string =>
  nodes
    .map((n) => {
      if (n.t === "text") return n.v;
      if (n.t === "math") return richText([{ math: n.html }]);
      if (!("c" in n)) return "";
      // Words in two paragraphs or cells don't run together. Parts of one sentence do.
      const inline = ["strong", "em", "code", "term"].includes(n.t);
      return inline ? textOf(n.c) : `${textOf(n.c)} `;
    })
    .join("");

export const sectionId = (label: string) =>
  `s_${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/** Every ## heading starts a section. So does each block at the end of the notes, such as common mistakes. */
export function topicSections(body: Node[]): Section[] {
  const sections: Section[] = [];
  const start = (kind: Section["kind"], label: string, nodes: Node[], heading?: Node[]) => {
    const id = sectionId(label);
    const same = sections.filter((s) => s.id === id || s.id.startsWith(`${id}_`)).length;
    sections.push({ id: same ? `${id}_${same + 1}` : id, label, heading: heading ?? [{ t: "text", v: label }], kind, nodes });
  };
  const isBlock = (n: Node): n is Block => n.t in LABELS;
  const ownSection = (n: Node) => isBlock(n) || n.t === "check";
  /** A block with more notes after it stays inside them. Otherwise those notes would land under its heading. */
  const ends = (from: number) => {
    const next = body.slice(from + 1).find((n) => !ownSection(n) && n.t !== "tip" && n.t !== "teacher");
    return !next || next.t === "h2";
  };
  body.forEach((n, i) => {
    const last = sections.at(-1);
    if (n.t === "h2") start("notes", textOf(n.c).trim(), [], n.c);
    else if (n.t === "check" && last?.kind === "check") last.nodes.push(n);
    else if (n.t === "check" && ends(i)) start("check", "Check yourself", [n]);
    else if (isBlock(n) && ends(i)) {
      const label = LABELS[n.t];
      start(n.t, n.title ? `${label}: ${n.title}` : label, n.c);
    } else if (!last) start("notes", "Notes", [n]);
    else last.nodes.push(n);
  });
  return sections;
}

export type GuideTopic = { topic: Topic; terms: Term[]; tips: Node[]; mistakes: Node[] };

/** Source numbers point at a list that only the topic page has. */
const withoutCites = (nodes: Node[]): Node[] =>
  nodes.flatMap((n): Node[] => (n.t === "cite" ? [] : "c" in n ? [{ ...n, c: withoutCites(n.c) }] : [n]));

/** The parts of each topic worth a last look before a test. The rest stays on the topic's own page. */
export const guideTopics = (unit: Unit): GuideTopic[] =>
  unit.topics.map((topic) => {
    const inside = (kind: "tip" | "mistakes") =>
      withoutCites(topic.body.flatMap((n) => (n.t === kind ? n.c : [])));
    return {
      topic,
      terms: unit.terms.filter((t) => t.mustKnow && t.topicId === topic.id),
      tips: inside("tip"),
      mistakes: inside("mistakes"),
    };
  });

/** 200 words a minute: a normal pace for reading to learn. */
const minutes = (text: string[]) =>
  Math.max(1, Math.round(text.join(" ").split(/\s+/).filter(Boolean).length / 200));

export const topicMinutes = (topic: Topic, terms: Term[]) =>
  minutes([topic.title, topic.focus, topic.plain, ...terms.flatMap((t) => [t.term, t.definition, t.whyItMatters])]);

export const guideMinutes = (unit: Unit) =>
  minutes([
    ...unit.bigPicture.flatMap((s) => [s.title, s.body]),
    ...unit.timeline.map((e) => e.label),
    ...unit.objectives,
    ...unit.formulas.flatMap((f) => [f.name, f.note ?? ""]),
    ...guideTopics(unit).flatMap((g) => [
      g.topic.title,
      g.topic.summary ?? g.topic.focus,
      ...g.terms.flatMap((t) => [t.term, t.definition]),
      textOf(g.tips),
      textOf(g.mistakes),
    ]),
  ]);
