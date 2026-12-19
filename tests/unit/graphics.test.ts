import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, test } from "vitest";
import { Prose } from "@/components/learn/prose";
import { plotLine } from "@/lib/content/chart-labels";
import { parseMdx } from "@/lib/content/mdx";
import type { Chart, Flow } from "@/lib/content/types";

const read = (source: string) => parseMdx(source, () => null);
const errors = (source: string) => read(source).errors.join("\n");
const html = (source: string) =>
  renderToStaticMarkup(createElement(Prose, { nodes: read(source).body, terms: [] }));

const ATTRIBUTES = `type="bar" title="Track in use" unit="miles" alt="Track grew."`;
const TABLE = "| Year | Miles |\n|---|---|\n| 1860 | 30,600 |\n| 1900 | 193,300 |";
const chart = (table = TABLE, attributes = ATTRIBUTES, under = "") =>
  `<Chart ${attributes}>\n\n${table}\n${under && `\n${under}\n`}\n</Chart>`;
const numbers = (...cells: string[]) =>
  `| Year | Miles |\n|---|---|\n${cells.map((cell, i) => `| ${1860 + i} | ${cell} |`).join("\n")}`;
const TWO = (a: string, b: string) =>
  `| Y | Barrels | Dollars |\n|---|---|---|\n| 1 | ${a} | ${b} |\n| 2 | ${b} | ${a} |`;
const flow = (list = "1. Prices fell.\n2. Farmers organized.\n3. States passed laws.") =>
  `<Flow title="Why farmers organized">\n\n${list}\n\n</Flow>`;
const node = <T>(source: string) => read(source).body[0] as T;

describe("charts", () => {
  test("a table becomes rows of numbers", () => {
    expect(errors(chart())).toBe("");
    expect(node<Chart>(chart())).toMatchObject({
      kind: "bar",
      unit: "miles",
      columns: ["Year", "Miles"],
      rows: [
        { label: "1860", values: [{ text: "30,600", n: 30600 }] },
        { label: "1900", values: [{ text: "193,300", n: 193300 }] },
      ],
    });
  });

  test.each([
    ["4.5", 4.5],
    ["$1,200.50", 1200.5],
    ["12%", 12],
    ["0.5%", 0.5],
    ["1234", 1234],
  ])("%s is a number", (text, n) => {
    expect(errors(chart(numbers(text, text)))).toBe("");
    expect(node<Chart>(chart(numbers(text, text))).rows[0]!.values[0]).toEqual({ text, n });
  });

  test("sources work in the title, a cell, and the line under the table", () => {
    const source = chart(
      numbers('1 <Cite n="3" />', '2<Cite n="1" />'),
      `type="bar" title='Track<Cite n="1" />' alt="Track grew."`,
      'Main lines only.<Cite n="2" />',
    );
    expect(errors(source)).toBe("");
    expect(read(source).refs).toMatchObject({ cites: [1, 2, 3, 1], uncited: [] });
    const { title, note, rows } = node<Chart>(source);
    expect(title).toEqual([
      { t: "text", v: "Track" },
      { t: "cite", n: 1 },
      { t: "cite", n: 3 },
    ]);
    expect(note).toEqual([
      { t: "text", v: "Main lines only." },
      { t: "cite", n: 2 },
    ]);
    expect(rows[1]!.values[0]!.text).toBe("2");
  });

  test("a chart that cites nothing is noted, for a warning", () => {
    expect(read(chart()).refs.uncited).toEqual(["Track in use"]);
  });

  test.each([
    ["no title", chart(TABLE, 'type="bar" alt="x"'), 'needs title="..."'],
    ["no alt", chart(TABLE, 'type="bar" title="x"'), 'needs alt="..."'],
    ["no type", chart(TABLE, 'title="x" alt="x"'), 'needs type="..."'],
    ["another type", chart(TABLE, 'type="pie" title="x" alt="x"'), 'type must be "bar" or "line"'],
    ["words for a number", chart(numbers("1", "about 30")), `"about 30" in row 3 isn't a number`],
    ["a misplaced comma", chart(numbers("1", "30,60")), `"30,60" in row 3 isn't a number`],
    ["an empty cell", chart(numbers("1", "")), "isn't a number"],
    ["a number below zero", chart(numbers("1", "-4")), "below zero"],
    ["all zeros", chart(numbers("0", "0")), "needs a number above zero"],
    ["dollars next to percents", chart(numbers("$1", "4%")), "mixes kinds of numbers"],
    [
      "a number over 12 characters",
      chart(numbers("1", "1,000,000,000")),
      "row 3, column 2 is 13 characters. The limit is 12",
    ],
    [
      "two columns with no unit",
      chart(TWO("1", "2"), 'type="bar" title="x" alt="x"'),
      "say what both are counted in",
    ],
    ["one row", chart(numbers("1")), "needs 2 to 12 rows under the headings. It has 1"],
    ["too many rows", chart(numbers(...Array(13).fill("1"))), "It has 13"],
    ["a short row", chart("| Y | A | B |\n|---|---|---|\n| 1 | 2 |\n| 2 | 3 | 4 |"), "row 2 has 2 cells"],
    ["a long row", chart("| Y | A |\n|---|---|\n| 1 | 2 | 9 |\n| 2 | 3 |"), "row 2 has 3 cells"],
    ["headings that don't match", chart("| Y | A | B |\n|---|---|\n| 1 | 2 | 3 |"), "as many --- columns"],
    [
      "three number columns",
      chart("| Y | A | B | C |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |\n| 2 | 2 | 3 | 4 |"),
      "It has 3",
    ],
    ["no table", chart("Some words"), "needs one table"],
    ["two lines of text", chart(TABLE, ATTRIBUTES, "One.\n\nTwo."), "at most one line of text"],
    ["bold in a cell", chart(numbers("1", "**2**")), "can only be plain text"],
    [
      "a tag in the title",
      chart(TABLE, `type="bar" alt="x" title="<b>x</b>"`),
      "title can only be plain text",
    ],
    [
      "a tag in the alt",
      chart(TABLE, `type="bar" title="x" alt="<img src=x>"`),
      "alt can only be plain text",
    ],
    ["a long title", chart(TABLE, `type="bar" alt="x" title="${"x".repeat(101)}"`), "The limit is 100"],
    ["an unknown attribute", chart(TABLE, `${ATTRIBUTES} onclick="x"`), 'no "onclick" attribute'],
    [
      "years out of order",
      chart("| Y | A |\n|---|---|\n| 1900 | 2 |\n| 1860 | 3 |", 'type="line" title="x" alt="x"'),
      "must go from low to high",
    ],
    [
      "a long label on a line chart",
      chart("| Y | A |\n|---|---|\n| Before the war | 2 |\n| After | 3 |", 'type="line" title="x" alt="x"'),
      "too long for a line chart",
    ],
  ])("%s is an error", (_, source, message) => expect(errors(source)).toContain(message));

  test("one problem gives one message", () => {
    expect(read(chart(numbers("1", "lots"))).errors).toHaveLength(1);
  });

  test("the picture has its description, and the table has every number", () => {
    const page = html(chart());
    expect(page).toContain('role="img" aria-label="Track grew."');
    expect(page).toMatch(/<th scope="row"[^>]*>1860<\/th><td[^>]*>30,600<\/td>/);
    expect(page).not.toContain("<script");
  });

  test("the longest bar is full width, and the rest are in proportion", () => {
    expect(
      html(chart(numbers("50", "200", "0")))
        .match(/<rect[^>]*width="([\d.]+)%"/g)!
        .map((r) => /width="([\d.]+)/.exec(r)![1]),
    ).toEqual(["25", "100", "0"]);
  });

  test("two columns are fine with a unit, or with the same sign on every number", () => {
    expect(errors(chart(TWO("1", "2")))).toBe("");
    for (const [a, b] of [
      ["$1", "$2"],
      ["1%", "2%"],
    ])
      expect(errors(chart(TWO(a!, b!), 'type="bar" title="x" alt="x"'))).toBe("");
  });

  test.each([
    ["Minutes", "0", "10", true],
    ["Meters", "1000", "2000", true],
    ["Age", "Under 10", "10–20", true],
    ["Year", "1860", "1870", false],
    ["Decade", "1860s", "1870s", false],
    ["Region", "North", "South", false],
  ])("the heading %s over %s and %s is on the chart: %s", (name, a, b, shown) => {
    for (const type of ["bar", "line"]) {
      const source = chart(
        `| ${name} | A |\n|---|---|\n| ${a} | 1 |\n| ${b} | 2 |`,
        `type="${type}" title="x" alt="x"`,
      );
      expect(errors(source)).toBe("");
      expect(html(source).split("<table")[0]!.includes(`>${name}<`)).toBe(shown);
    }
  });

  test("text that looks like HTML stays text", () => {
    expect(html(chart(numbers("1", "2").replace("1860", "1 \\< 2 &amp;")))).toContain("1 &lt; 2 &amp;");
  });

  test("copied notes include the numbers", () => {
    expect(read(chart(TABLE, ATTRIBUTES, "Main lines only.")).plain).toBe(
      "Track in use (miles)\nYear | Miles\n1860 | 30,600\n1900 | 193,300\nMain lines only.",
    );
  });
});

describe("line charts", () => {
  const rows = (...all: [string, ...number[]][]) =>
    all.map(([label, ...ns]) => ({ label, values: ns.map((n) => ({ text: n.toLocaleString("en-US"), n })) }));

  test("years and numbers are spaced by distance, and words evenly", () => {
    expect(plotLine(rows(["0", 1], ["5", 2], ["20", 3])).ticks.map((t) => t.x)).toEqual([0, 25, 100]);
    expect(plotLine(rows(["1860", 1], ["1870", 2], ["1900", 3])).ticks.map((t) => t.x)).toEqual([0, 25, 100]);
    expect(plotLine(rows(["Spring", 1], ["Summer", 2], ["Fall", 3])).ticks.map((t) => t.x)).toEqual([
      0, 50, 100,
    ]);
  });

  test("the scale starts at zero", () => {
    expect(plotLine(rows(["1860", 50], ["1870", 100])).lines[0]!.map((p) => p.y)).toEqual([50, 0]);
  });

  test("a few numbers all fit, so the table isn't needed", () => {
    expect(plotLine(rows(["1860", 30600], ["1870", 52900], ["1880", 93300], ["1890", 166700])).complete).toBe(
      true,
    );
    expect(plotLine(rows(["0", 100, 100], ["10", 82, 49], ["20", 67, 24], ["30", 55, 12])).complete).toBe(
      true,
    );
  });

  test("crowded numbers are left off, the ends stay, and the table shows", () => {
    const crowded = rows(
      ...Array.from({ length: 12 }, (_, i): [string, number] => [String(1860 + i), 100000 + i]),
    );
    const plot = plotLine(crowded);
    expect(plot.complete).toBe(false);
    expect(plot.lines[0]![0]!.side).toBeDefined();
    expect(plot.lines[0]!.at(-1)!.side).toBeDefined();
    const table = `| Year | Miles |\n|---|---|\n${crowded.map((r) => `| ${r.label} | ${r.values[0]!.text} |`).join("\n")}`;
    expect(html(chart(table, 'type="line" title="x" alt="x"'))).not.toContain("sr-only");
  });
});

describe("flows", () => {
  test("a numbered list becomes steps", () => {
    const source = flow('1. Prices fell.<Cite n="1" />\n2. Farmers\n   organized.\n3. States passed laws.');
    expect(errors(source)).toBe("");
    expect(node<Flow>(source).steps).toEqual([
      [
        { t: "text", v: "Prices fell." },
        { t: "cite", n: 1 },
      ],
      [{ t: "text", v: "Farmers organized." }],
      [{ t: "text", v: "States passed laws." }],
    ]);
    expect(read(source).plain).toBe(
      "Why farmers organized\n1. Prices fell.\n2. Farmers organized.\n3. States passed laws.",
    );
  });

  test("the steps are a list, and the arrows are hidden from screen readers", () => {
    const page = html(flow());
    expect(page.match(/<li/g)).toHaveLength(3);
    expect(page.match(/<span aria-hidden="true"/g)).toHaveLength(2);
  });

  test.each([
    ["no title", flow().replace(/ title="[^"]*"/, ""), 'needs title="..."'],
    ["two steps", flow("1. a\n2. b"), "needs 3 to 6 steps. It has 2"],
    ["seven steps", flow(Array(7).fill("1. a").join("\n")), "It has 7"],
    ["bullets", flow("- a\n- b\n- c"), "needs one numbered list"],
    ["a nested list", flow("1. a\n   - b\n2. c\n3. d"), "step 1 must be one line"],
    ["a long step", flow(`1. ${"x".repeat(161)}\n2. b\n3. c`), "step 1 is 161 characters"],
    ["an empty step", flow("1. a\n2.\n3. c"), "step 2 is empty"],
    ["a key term in a step", flow('1. <Term id="x">a</Term>\n2. b\n3. c'), "can only be plain text"],
    ["a link", flow("1. https://example.com\n2. b\n3. c"), "can only be plain text"],
  ])("%s is an error", (_, source, message) => expect(errors(source)).toContain(message));
});
