import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { compile } from "@/lib/content/compile";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "content-"));
  cpSync("content/_fixtures/sample-course", join(root, "courses/sample-course"), { recursive: true });
  cpSync("content/_fixtures/_public", join(root, "public"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const course = (path: string) => join(root, "courses/sample-course", path);
const errors = () =>
  compile([{ dir: join(root, "courses"), isFixture: false }], join(root, "public")).errors.join("\n");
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
  edit(TOPIC, /pass3:.*(\n {4}.*)*/, "pass3: null");
  expect(errors()).not.toBe("");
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
