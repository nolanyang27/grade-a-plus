import { expect, test } from "vitest";
import { guideMinutes, guideTopics, topicMinutes, topicSections } from "@/lib/content/guide";
import type { Node } from "@/lib/content/types";
import sample from "../support/sample";

const unit = sample.units[0]!;
const guide = guideTopics(unit);
const everyNode = (nodes: Node[]): Node[] => nodes.flatMap((n) => [n, ...("c" in n ? everyNode(n.c) : [])]);

test("every topic is in the guide, in order", () => {
  expect(guide.map((g) => g.topic.id)).toEqual(unit.topics.map((t) => t.id));
});

test("only must-know terms, each under its own topic", () => {
  expect(guide[1]!.terms.map((t) => t.term)).toEqual(["Toll War", "River Compact"]);
  expect(guide.flatMap((g) => g.terms).length).toBe(unit.terms.filter((t) => t.mustKnow).length);
});

test("tips and mistakes come along, the notes and questions don't", () => {
  expect(JSON.stringify(guide[0]!.tips)).toContain("name the resource");
  expect(JSON.stringify(guide[0]!.mistakes)).toContain("Dating the census");
  expect([guide[1]!.tips, guide[1]!.mistakes]).toEqual([[], []]);
  expect(JSON.stringify(guide.map((g) => [g.tips, g.mistakes]))).not.toContain("Fish spoiled");
});

test("source numbers are left out, because the list they point to is on the topic page", () => {
  const cite: Node = { t: "cite", n: 1 };
  const text: Node = { t: "text", v: "Name the toll." };
  const topic = { ...unit.topics[0]!, body: [{ t: "tip", c: [{ t: "p", c: [text, cite] }] }] as Node[] };
  const [entry] = guideTopics({ ...unit, topics: [topic] });
  expect(everyNode(entry!.tips)).toEqual([{ t: "p", c: [text] }, text]);
});

const text = (v: string): Node => ({ t: "text", v });
const p = (v: string): Node => ({ t: "p", c: [text(v)] });
const h2 = (v: string): Node => ({ t: "h2", c: [text(v)] });
const check: Node = { t: "check", q: "Why?", a: "Salt." };
const labels = (body: Node[]) => topicSections(body).map((s) => s.label);

test("each heading and each block after the notes is a section", () => {
  expect(labels(unit.topics[0]!.body)).toEqual([
    "Why salt mattered",
    "Where they were",
    "Common mistakes",
    "Check yourself",
  ]);
  expect(labels(unit.topics[1]!.body)).toEqual([
    "The Toll War",
    "The fix",
    "Know the difference: Compact or Charter?",
    "Check yourself",
  ]);
});

test("notes before any heading still get one", () => {
  expect(labels([p("Hello."), h2("Next")])).toEqual(["Notes", "Next"]);
});

test("a block in the middle of the notes stays in its section", () => {
  const mistakes: Node = { t: "mistakes", c: [p("Mixing them up.")] };
  const sections = topicSections([h2("Tolls"), mistakes, p("More notes."), check, h2("Votes"), check, check]);
  expect(sections.map((s) => [s.label, s.nodes.length])).toEqual([
    ["Tolls", 2],
    ["Check yourself", 1],
    ["Votes", 0],
    ["Check yourself", 2],
  ]);
});

test("every section has its own address, even with the same heading", () => {
  const ids = topicSections([h2("The fix"), h2("The fix"), h2("Why? 1731!")]).map((s) => s.id);
  expect(ids).toEqual(["s_the-fix", "s_the-fix_2", "s_why-1731"]);
});

test("reading time comes from the words on the page", () => {
  const long = { ...unit.topics[0]!, plain: "word ".repeat(1000) };
  expect(topicMinutes(long, [])).toBe(5);
  expect(topicMinutes({ ...long, plain: "" }, [])).toBe(1);
  expect(guideMinutes(unit)).toBeGreaterThanOrEqual(1);
});
