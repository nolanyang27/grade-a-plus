import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { compile } from "@/lib/content/compile";
import { mathml } from "@/lib/content/mdx";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "content-"));
  cpSync("content/_fixtures/sample-course", join(root, "courses/sample-course"), { recursive: true });
  cpSync("content/_fixtures/exam-dates.yaml", join(root, "courses/exam-dates.yaml"));
  cpSync("content/_fixtures/_public", join(root, "public"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const course = (path: string) => join(root, "courses/sample-course", path);
const report = () => compile([{ dir: join(root, "courses"), isFixture: false }], join(root, "public"));
const errors = () => report().errors.join("\n");
function edit(path: string, from: string | RegExp, to: string) {
  const text = readFileSync(course(path), "utf8");
  expect(
    text.replace(from, () => to),
    `${from} isn't in ${path}`,
  ).not.toBe(text);
  writeFileSync(
    course(path),
    text.replace(from, () => to),
  );
}
const TOPIC = "units/u1/topics/1-1-salt-towns.mdx";

test("the sample course has no errors", () => expect(errors()).toBe(""));

test("a unit or topic that nobody lists is an error", () => {
  cpSync(course("units/u2"), course("units/u3"), { recursive: true });
  cpSync(course(TOPIC), course("units/u1/topics/1-9-extra.mdx"));
  expect(errors()).toContain("units/u3: not listed in course.yaml");
  expect(errors()).toContain("1-9-extra.mdx: not listed in unit.yaml");
});

test("a listed file that doesn't exist is an error", () => {
  rmSync(course(TOPIC));
  expect(errors()).toContain("1-1-salt-towns.mdx: missing");
});

test.each(["\\(x\\)", "\\[x\\]"])("math written as %s is an error", (math) => {
  writeFileSync(course(TOPIC), `${readFileSync(course(TOPIC), "utf8")}\n\nThe value ${math} matters.\n`);
  expect(errors()).toContain("write math between dollar signs");
});

test("\\( \\) inside a tag's attributes is fine", () => {
  writeFileSync(
    course(TOPIC),
    `${readFileSync(course(TOPIC), "utf8")}\n\n<Check q="What is \\(1 + 1\\)?" a="\\(2\\)" />\n`,
  );
  expect(errors()).toBe("");
});

test("verified content can't skip a check, a source, or a TODO", () => {
  edit(TOPIC, /\n {2}pass2:.*(\n {4}.*)*/, "");
  expect(errors()).toContain("needs both checks");
});

test("the third check is optional", () => {
  edit(TOPIC, /\n {2}pass3:.*(\n {4}.*)*/, "");
  expect(errors()).toBe("");
});

test("a TODO-VERIFY blocks verified content", () => {
  writeFileSync(course(TOPIC), `${readFileSync(course(TOPIC), "utf8")}\n\nTODO-VERIFY\n`);
  expect(errors()).toContain("still has a TODO-VERIFY");
});

test("a question without an answer is an error", () => {
  edit("units/u1/questions.yaml", /\n\s+answer:.*/, "");
  expect(errors()).toContain("needs one answer");
});

test("content can't mention the private source folder", () => {
  writeFileSync(course(TOPIC), `${readFileSync(course(TOPIC), "utf8")}\n\nSee resources/notes.pdf\n`);
  expect(errors()).toContain("mentions resources/");
});

test("a chart with no source is an error once its topic is verified, and a warning before that", () => {
  const path = "units/u1/topics/1-2-river-compact.mdx";
  expect(report().warnings).toEqual([]);
  edit(path, 'six in 1731.<Cite n="1" />', 'six in 1731.<Cite n="9" />');
  expect(errors()).toContain('<Cite n="9"> but there are 2 sources');
  edit(path, '<Cite n="9" />', "");
  expect(errors()).toContain("doesn't say where its numbers come from");
  edit(path, "status: verified", "status: review");
  expect(errors()).not.toContain("doesn't say where its numbers come from");
  expect(report().warnings.join()).toContain("doesn't say where its numbers come from");
});

describe("exam dates", () => {
  const DATES = "../exam-dates.yaml";

  test("a course that names its exam gets the date", () => {
    expect(report().courses[0]!.exam).toEqual({ date: "2099-05-04", late: "2099-05-19" });
  });

  test("a course that doesn't name one gets nothing", () => {
    edit("course.yaml", /\nexam:.*/, "");
    expect(errors()).toBe("");
    expect(report().courses[0]!.exam).toBeUndefined();
  });

  test("an exam that isn't in the file is an error, not a missing date", () => {
    edit("course.yaml", /\nexam:.*/, "\nexam: Sampel");
    expect(errors()).toContain('exam "Sampel" isn\'t in exam-dates.yaml');
  });

  test("only AP courses can name an exam", () => {
    edit("course.yaml", "level: AP", "level: Honors");
    expect(errors()).toContain("only AP courses have an exam date");
  });

  test("dates need a source and the day they were checked", () => {
    edit(DATES, /\nsource:.*/, "");
    expect(errors()).toContain("exam-dates.yaml: source");
  });

  test.each(["2099-02-30", "May 4", "2099-05-20"])("a date of %s is an error", (date) => {
    edit(DATES, "date: 2099-05-04", `date: ${date}`);
    expect(errors()).toContain("exam-dates.yaml: exams.Sample");
  });

  test("the real file is valid", () => {
    const real = compile([{ dir: "content/courses", isFixture: false }], "public");
    expect(real.errors).toEqual([]);
  });
});

test("a topic can leave out its points", () => {
  edit(TOPIC, /points:\n(  - .*\n)+/, "");
  expect(errors()).toBe("");
});

test.each(["Salt was **everything**.", "See <Cite n='1' />."])(
  "points are only text and math, so %s is an error",
  (text) => {
    edit(TOPIC, /points:\n/, `points:\n  - "${text}"\n`);
    expect(errors()).toContain("points are plain text and math");
  },
);

test("math is spaced the way print sets it", () => {
  const html = (tex: string) => mathml(tex, true);
  expect(html("(-1)^n")).toContain('(</mo><mo form="prefix">−</mo>');
  expect(html("x=-1")).toContain('=</mo><mo form="prefix">−</mo>');
  for (const tex of ["n-1", "(n)-1", "n!-1", "\\lvert x\\rvert-1"]) expect(html(tex)).toContain("<mo>−</mo>");
  expect(html("\\lvert x\\rvert")).toContain('lspace="0" rspace="0">|');
  expect(html("\\left\\lvert\\frac12\\right\\rvert").match(/stretchy="true"/g)).toHaveLength(2);
  expect(html("f\'\'\'(x)")).toContain('<mi>f</mi><mo lspace="0" rspace="0">′′′</mo>');
  expect(html("n\\ln n").match(/<mspace/g)).toHaveLength(2);
  expect(html("\\lim_{n\\to\\infty}a_n").match(/<mspace/g)).toHaveLength(1);
  expect(html("\\sin(x)")).not.toContain("<mspace");
});

test("math works in points, and half-open math is an error", () => {
  edit(TOPIC, /points:\n/, 'points:\n  - "Salt is \\\\(\\\\frac{1}{2}\\\\) the trade."\n');
  expect(errors()).toBe("");
  edit(TOPIC, /points:\n/, 'points:\n  - "Salt is \\\\(x of the trade."\n');
  expect(errors()).toContain("math needs both");
});

test("points can't be verified with a TODO-VERIFY in them", () => {
  edit(TOPIC, /points:\n/, 'points:\n  - "TODO-VERIFY: six towns."\n');
  expect(errors()).toContain("still has a TODO-VERIFY");
});

const QUESTIONS = "units/u1/questions.yaml";
test("a term no question tests fails a verified AP unit, by name", () => {
  edit(QUESTIONS, "terms: [osk-river]", "terms: []");
  expect(errors()).toContain("units/u1: no question tests this term: osk-river");
});

test("a question that tests a term the unit doesn't have is an error", () => {
  edit(QUESTIONS, "terms: [osk-river]", "terms: [osk-rivr]");
  expect(errors()).toContain('terms: "osk-rivr" isn\'t in terms.yaml');
});

test("a question still in review doesn't count as testing a term", () => {
  const text = readFileSync(course(QUESTIONS), "utf8");
  const at = text.indexOf("terms: [osk-river]");
  writeFileSync(
    course(QUESTIONS),
    text.slice(0, at) + text.slice(at).replace("status: verified", "status: review"),
  );
  expect(errors()).toContain("no question tests this term: osk-river");
});

test.each([
  ["a CP course", "course.yaml", /level: AP\nexam:.*/, "level: CP"],
  ["a unit in review", "units/u1/unit.yaml", "status: verified", "status: review"],
])("%s gets the same news as a warning", (_, file, from, to) => {
  edit(QUESTIONS, "terms: [osk-river]", "terms: []");
  edit(file, from, to);
  expect(errors()).toBe("");
  expect(report().warnings.join("\n")).toContain("no question tests this term: osk-river");
});

test("the terms a question tests are left out of what the site loads", () => {
  expect(JSON.stringify(report().courses)).not.toContain('"terms":["');
});

test("key terms are cards with the term in front and the definition on the back, ahead of extra cards", () => {
  for (const unit of report().courses[0]!.units) {
    const cards = unit.cards.slice(0, unit.terms.length);
    expect(cards.map((c) => [c.front, c.back])).toEqual(unit.terms.map((t) => [t.term, t.definition]));
    expect(cards.every((c) => c.isTerm)).toBe(true);
    const extra = unit.cards.slice(unit.terms.length);
    expect(extra.every((c) => !c.isTerm)).toBe(true);
    expect(extra.length / unit.cards.length).toBeLessThanOrEqual(0.25);
  }
});
