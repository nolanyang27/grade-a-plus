// Reads <Chart> and <Flow> from the notes. Both hold plain text and source numbers only, so nothing in them can become HTML.
import type { Chart, Flow, Line } from "./types";

/** The parts of a parsed node this file looks at. */
export type Block = { type: string; name?: string | null; value?: string; ordered?: boolean | null; attributes?: unknown[]; children?: Block[] };
type Tools = { fail: (message: string) => void; cite: (n: string | undefined) => number };
type Attributes = Record<string, string | undefined>;

export const LIMITS = { title: 100, unit: 40, alt: 300, note: 200, label: 40, lineLabel: 12, number: 12, rows: 12, step: 160 };

const CITE = /<Cite\s+n="([^"]*)"\s*\/>/;
const textOf = (line: Line) => line.map((part) => (part.t === "text" ? part.v : "")).join("").trim();

/** Tags and \( \) inside an attribute would show up as code. */
function plain(tag: string, name: string, text: string, max: number, fail: Tools["fail"]) {
  if (/<[a-z/!]|\\[([]/i.test(text)) fail(`${tag} ${name} can only be plain text${name === "title" ? ' and <Cite n="1" />' : ""}`);
  if (text.length > max) fail(`${tag} ${name} is ${text.length} characters. The limit is ${max}`);
}

function readTitle(tag: string, value: string, { fail, cite }: Tools): Line {
  // Splitting on a pattern with a group puts each source number between the pieces of text.
  const title = value
    .split(CITE)
    .map((part, i): Line[number] => (i % 2 ? { t: "cite", n: cite(part) } : { t: "text", v: part }))
    .filter((part) => part.t === "cite" || part.v);
  if (value.trim() && !textOf(title)) fail(`${tag} title needs words`);
  plain(tag, "title", textOf(title), LIMITS.title, fail);
  return title;
}

/** A cell, step, or line of text. Reports anything that isn't text or a <Cite>. */
function readLine(where: string, nodes: Block[], max: number, { fail, cite }: Tools): Line {
  const line = nodes.flatMap((node): Line => {
    if (node.type === "text") return [{ t: "text", v: node.value!.replace(/\s*\n\s*/g, " ") }];
    const n = node.name === "Cite" && (node.attributes as { name: string; value: unknown }[]).find((a) => a.name === "n")?.value;
    if (typeof n === "string") return [{ t: "cite", n: cite(n) }];
    fail(`${where} can only be plain text and <Cite n="1" />`);
    return [];
  });
  const { length } = textOf(line);
  if (length > max) fail(`${where} is ${length} characters. The limit is ${max}`);
  return line;
}

/** The one table or list a graphic is drawn from, plus an optional line of text above or below it. */
function readParts(tag: string, children: Block[], is: (node: Block) => boolean, wants: string, tools: Tools) {
  const found = children.filter(is);
  const notes = children.filter((node) => node.type === "paragraph" || node.name === "Cite");
  if (found.length !== 1 || notes.length > 1 || children.length > 1 + notes.length) {
    tools.fail(`${tag} needs ${wants}, and at most one line of text with it. Leave a blank line above and below it`);
    return null;
  }
  const note = notes[0] && readLine(`${tag} the line of text`, notes[0].name ? [notes[0]] : notes[0].children!, LIMITS.note, tools);
  return { main: found[0]!, note };
}

const NUMBER = /^(\$?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(%?)$/;

/** Where a row sits on a line chart: "1870", "c. 1870", "1870s", and "10" have a place. "Spring" doesn't. */
export const placeOf = (label: string) => {
  const number = /^(?:c\. )?(\d[\d,]*(?:\.\d+)?)s?$/.exec(label)?.[1];
  return number ? Number(number.replaceAll(",", "")) : null;
};

export function readChart(a: Attributes, children: Block[], tools: Tools): Chart | null {
  const { fail } = tools;
  const tag = `<Chart title="${(a.title ?? "").replace(CITE, "").trim()}">`;
  const kind = a.type === "line" ? "line" : "bar";
  if (a.type && a.type !== kind) fail(`${tag} type must be "bar" or "line"`);
  const title = readTitle(tag, a.title ?? "", tools);
  plain(tag, "unit", a.unit ?? "", LIMITS.unit, fail);
  plain(tag, "alt", a.alt ?? "", LIMITS.alt, fail);

  const parts = readParts(tag, children, (node) => node.type === "table", "one table, with as many --- columns as headings", tools);
  if (!parts) return null;
  const cites: Line = [];
  const cells = parts.main.children!.map((row, r) =>
    row.children!.map((cell, c) => {
      const line = readLine(`${tag} row ${r + 1}, column ${c + 1}`, cell.children!, r && c ? LIMITS.number : LIMITS.label, tools);
      cites.push(...line.filter((part) => part.t === "cite"));
      return textOf(line);
    }),
  );
  const [columns = [], ...body] = cells;
  if (columns.length < 2 || columns.length > 3) fail(`${tag} needs one or two columns of numbers after the first column. It has ${columns.length - 1}`);
  if (body.length < 2 || body.length > LIMITS.rows) fail(`${tag} needs 2 to ${LIMITS.rows} rows under the headings. It has ${body.length}`);
  if (columns.some((name) => !name)) fail(`${tag} every column needs a heading`);

  const signs = new Set<string>();
  const rows = body.map((row, r) => {
    const [label = "", ...numbers] = row;
    if (row.length !== columns.length) fail(`${tag} row ${r + 2} has ${row.length} cells, and the headings have ${columns.length}`);
    if (!label) fail(`${tag} row ${r + 2} needs a label in its first column`);
    if (kind === "line" && label.length > LIMITS.lineLabel) fail(`${tag} "${label}" is too long for a line chart. Use up to ${LIMITS.lineLabel} characters, or type="bar"`);
    const values = numbers.map((text) => {
      const match = NUMBER.exec(text);
      if (match) signs.add(match[1]! + match[3]!);
      else if (/^[-−–]\s?\$?[\d.]/.test(text)) fail(`${tag} "${text}" is below zero, which charts can't show. Use a plain table`);
      else fail(`${tag} "${text}" in row ${r + 2} isn't a number. Write it like 30,600 or 4.5 or $12 or 8%, and put words in unit="..."`);
      return { text, n: match ? Number(match[2]!.replaceAll(",", "")) : 0 };
    });
    return { label, values };
  });
  if (signs.size > 1) fail(`${tag} mixes kinds of numbers. Every number shares one scale, so use $ or % on all of them or none`);
  if (columns.length === 3 && signs.has("") && !a.unit?.trim()) fail(`${tag} has two columns of numbers, so say what both are counted in with unit="...". If they aren't the same unit, use two charts`);
  if (signs.size && rows.every((row) => row.values.every((v) => v.n === 0))) fail(`${tag} needs a number above zero`);
  const places = rows.map((row) => placeOf(row.label));
  if (kind === "line" && places.every((p) => p !== null) && places.some((p, i) => i > 0 && p! <= places[i - 1]!)) fail(`${tag} the first column must go from low to high, with no repeats`);

  // Links can't go inside the picture, so sources from the table move up to the title.
  const inTitle = cites.filter((c, i) => ![...title, ...cites.slice(0, i)].some((x) => x.t === "cite" && c.t === "cite" && x.n === c.n));
  return { t: "chart", kind, title: [...title, ...inTitle], ...(a.unit && { unit: a.unit }), alt: a.alt ?? "", columns, rows, ...(parts.note && { note: parts.note }) };
}

export function readFlow(a: Attributes, children: Block[], tools: Tools): Flow | null {
  const { fail } = tools;
  const tag = `<Flow title="${(a.title ?? "").replace(CITE, "").trim()}">`;
  const title = readTitle(tag, a.title ?? "", tools);
  const parts = readParts(tag, children, (node) => node.type === "list" && !!node.ordered, "one numbered list (1. 2. 3.)", tools);
  if (!parts) return null;
  const items = parts.main.children!;
  if (items.length < 3 || items.length > 6) fail(`${tag} needs 3 to 6 steps. It has ${items.length}`);
  const steps = items.map((item, i) => {
    const [first, ...rest] = item.children!;
    if (!first) fail(`${tag} step ${i + 1} is empty`);
    if (rest.length) fail(`${tag} step ${i + 1} must be one line, with nothing nested under it`);
    return first ? readLine(`${tag} step ${i + 1}`, first.type === "paragraph" ? first.children! : [first], LIMITS.step, tools) : [];
  });
  return { t: "flow", title, steps, ...(parts.note && { note: parts.note }) };
}
