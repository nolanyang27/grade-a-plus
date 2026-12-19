import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { compile } from "@/lib/content/compile";
import { searchDocs } from "@/lib/search/docs";
import { createSearch, PAGES } from "@/lib/search/engine";

const { courses } = compile([{ dir: "content/_fixtures", isFixture: true }], "content/_fixtures/_public");
const course = courses.find((c) => c.id === "sample-course")!;
const docs = searchDocs(course);
const search = createSearch();
search.add(docs);
const top = (query: string) => search.search(query)[0]?.docs[0];

describe("what's in the index", () => {
  it("has every kind of thing, with links to the right place", () => {
    expect(new Set(docs.map((d) => d.type))).toEqual(
      new Set(["course", "unit", "topic", "term", "person", "event"]),
    );
    expect(docs.find((d) => d.title === "Oma Teld")).toMatchObject({
      type: "person",
      context: "Sample · Unit 1",
      href: "/c/sample-course/u1/learn/1-3-lantern-strike#oma-teld",
    });
    expect(new Set(docs.map((d) => d.id)).size).toBe(docs.length);
  });
  it("holds no questions, choices' explanations, flashcards, or definitions", () => {
    const text = JSON.stringify(docs);
    expect(text).not.toContain("ZQX-ANSWER-CANARY");
    for (const unit of course.units) {
      for (const q of parse(
        readFileSync(`content/_fixtures/sample-course/units/${unit.slug}/questions.yaml`, "utf8"),
      ) as { prompt: string; choices?: { explanation: string }[] }[]) {
        expect(text).not.toContain(q.prompt);
        for (const c of q.choices ?? []) expect(text).not.toContain(c.explanation);
      }
      for (const t of unit.terms) expect(text).not.toContain(t.definition);
      for (const c of unit.cards) if (!c.isTerm) expect(text).not.toContain(c.front);
    }
  });
  it("leaves out anything that isn't verified", () => {
    const draft = structuredClone(course);
    draft.units[0]!.topics[2]!.status = "review";
    const text = JSON.stringify(searchDocs(draft));
    expect(text).not.toContain("lantern-strike");
    expect(text).toContain("River Compact");
    expect(searchDocs({ ...course, status: "draft" })).toEqual([]);
  });
});

describe("finding things", () => {
  it("a topic, a term, a person, an event, and a page", () => {
    expect(top("salt towns")).toMatchObject({ type: "topic" });
    expect(top("molar")).toMatchObject({ type: "term", title: "Molarity" });
    expect(top("oma")).toMatchObject({ type: "person" });
    expect(top("toll war")).toMatchObject({ type: "event", title: "Toll War" });
    expect(top("setting")).toMatchObject({ type: "page", href: "/settings" });
  });
  it("forgives a typo, and accents don't matter", () => {
    expect(top("molarrity")?.title).toBe("Molarity");
    const accents = createSearch();
    accents.add([{ id: "x", type: "person", title: "José Martí", href: "/x" }]);
    expect(accents.search("jose marti")[0]!.docs[0]!.id).toBe("x");
  });
  it("ignores ordinary words", () => {
    expect(top("what is the molarity")?.title).toBe("Molarity");
    expect(search.search("the molarity")).toEqual(search.search("molarity"));
    expect(search.search("the").length).toBeGreaterThan(0);
  });
  it("prefers results with every word, and settles for any when there are none", () => {
    const titles = (q: string) => search.search(q).flatMap((g) => g.docs.map((d) => d.title));
    expect(titles("toll war")).not.toContain("The River Compact sets one toll");
    expect(titles("toll zebra")).toContain("Toll War");
    expect(titles("zebra quokka")).toEqual([]);
  });
  it("returns every match, not just the first few", () => {
    const big = createSearch();
    big.add(
      Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, type: "term", title: `Treaty ${i}`, href: "/x" })),
    );
    expect(big.search("treaty")[0]!.docs).toHaveLength(12);
  });
  it("starts with courses and pages", () =>
    expect(search.search(" ").map((g) => [g.type, g.docs.length])).toEqual([
      ["course", 1],
      ["page", PAGES.length],
    ]));
  it("adding a course twice doesn't repeat it", () => {
    search.add(docs);
    expect(search.search("")[0]!.docs).toHaveLength(1);
  });
});
