// Turns a topic's MDX into plain data. Anything outside the allowed list is an error; nothing is ever executed.
import katex from "katex";
import type { PhrasingContent, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { type Block, readChart, readFlow } from "./graphics";
import type { Node, Rich } from "./types";

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMdx);

export function mathml(tex: string, display: boolean): string {
  return spaced(katex.renderToString(tex, { output: "mathml", displayMode: display, throwOnError: true, trust: false, strict: "error" }));
}

/** A function's name, such as ln, with or without something over or under it. */
const NAME = "<mi>[a-z]{2,}</mi><mo>\u2061</mo>";
const THIN = '<mspace width="0.1667em"/>';
/** Browsers space MathML by rules KaTeX leaves to them, and get these wrong: |x|, (-1), and n ln n. */
function spaced(html: string): string {
  return (
    html
      .replace(/<mo stretchy="false">\u2223<\/mo>/g, '<mo stretchy="false" lspace="0" rspace="0">|</mo>')
      .replace(/<mo fence="true">\u2223<\/mo>/g, '<mo fence="true" stretchy="true" symmetric="true" lspace="0" rspace="0">|</mo>')
      // Primes are already raised, so as a superscript they'd be tiny and too high.
      .replace(/<msup>(<mi>[^<]+<\/mi>)(?:<mrow>)?((?:<mo[^>]*>\u2032<\/mo>)+)(?:<\/mrow>)?<\/msup>/g, (_, base: string, marks: string) =>
        `<mrow>${base}<mo lspace="0" rspace="0">${marks.replace(/<[^>]+>/g, "")}</mo></mrow>`,
      )
      // A minus sign right after another sign, such as ( or =, belongs to the number after it.
      .replace(/(<mo[^>]*>[^<)\]!|\u2032]+<\/mo>(?:<mtext>\s*<\/mtext>)?)<mo>\u2212<\/mo>/g, '$1<mo form="prefix">\u2212</mo>')
      .replace(new RegExp(`(</m(?:i|n|sup|sub|frac)>|\\)</mo>)(?=(?:<(?:munder|msup)><mrow>)?${NAME})`, "g"), `$1${THIN}`)
      .replace(new RegExp(`(<(munder|msup)><mrow>${NAME}</mrow>.*?</\\2>|${NAME}(?!</mrow>))(?!<mo stretchy="false">\\()`, "g"), `$1${THIN}`)
  );
}

/** Full-size fractions, limits, and sums inside a line, the way a test prints them. */
const inline = (tex: string) => mathml(`\\displaystyle ${tex}`, false);

/**
 * Turns \( ... \) in YAML text into MathML in the line, and \[ ... \] into a line of its own. Dollar signs stay dollar
 * signs. A leftover \( or \[ is an error, because students would see it as typed.
 */
export function rich(text: string): Rich {
  if (!/\\[()[\]]/.test(text)) return text;
  const parts = text.split(/(\\\(.+?\\\)|\\\[.+?\\\])/s).map((part, i) => {
    if (i % 2) return { math: part[1] === "[" ? mathml(part.slice(2, -2), true) : inline(part.slice(2, -2)) };
    if (/\\[()[\]]/.test(part)) throw new Error("math needs both \\( and \\), or both \\[ and \\]");
    return part;
  });
  return parts.filter((part) => part !== "");
}

const texOf = (math: string) => (/<annotation[^>]*>(.*?)<\/annotation>/s.exec(math)?.[1] ?? "").replace(/^\\displaystyle /, "");

export const richText = (r: Rich): string =>
  typeof r === "string" ? r : r.map((p) => (typeof p === "string" ? p : texOf(p.math))).join("");

type Jsx = { name: string | null; attributes: unknown[]; children: unknown[] };
const CONTAINERS = { WorkedExample: "example", Difference: "difference", TeacherNote: "teacher" } as const;
const ATTRIBUTES: Record<string, { required: string[]; optional?: string[] }> = {
  WorkedExample: { required: [], optional: ["title"] },
  Difference: { required: [], optional: ["title"] },
  TeacherNote: { required: [] },
  Check: { required: ["q", "a"] },
  Term: { required: ["id"] },
  Figure: { required: ["src", "alt", "credit", "license"], optional: ["caption"] },
  Chart: { required: ["type", "title", "alt"], optional: ["unit"] },
  Flow: { required: ["title"] },
  Formula: { required: ["tex"] },
  Cite: { required: ["n"] },
};

export type MdxRefs = { terms: string[]; cites: number[]; figures: string[]; /** Titles of charts that cite nothing. */ uncited: string[] };

export function parseMdx(
  source: string,
  figureSize: (src: string) => { width: number; height: number } | null,
): { body: Node[]; errors: string[]; refs: MdxRefs; plain: string } {
  const errors: string[] = [];
  const refs: MdxRefs = { terms: [], cites: [], figures: [], uncited: [] };
  let tree;
  try {
    tree = parser.parse(source);
  } catch (error) {
    return { body: [], errors: [`can't be parsed: ${(error as Error).message}`], refs, plain: "" };
  }

  const attrs = (node: Jsx): Record<string, string> | null => {
    const name = node.name ?? "";
    const spec = ATTRIBUTES[name];
    if (!spec) {
      errors.push(`<${name || ">"}> isn't an allowed component`);
      return null;
    }
    const out: Record<string, string> = {};
    for (const raw of node.attributes as { type: string; name: string; value: unknown }[]) {
      if (raw.type !== "mdxJsxAttribute" || typeof raw.value !== "string") {
        errors.push(`<${name}> may only use plain "quoted" attributes`);
        continue;
      }
      if (![...spec.required, ...(spec.optional ?? [])].includes(raw.name)) errors.push(`<${name}> has no "${raw.name}" attribute`);
      out[raw.name] = raw.value;
    }
    for (const key of spec.required) if (!out[key]?.trim()) errors.push(`<${name}> needs ${key}="..."`);
    return out;
  };

  const tryMath = (tex: string, display: boolean) => {
    try {
      return display ? mathml(tex, true) : inline(tex);
    } catch (error) {
      errors.push(`formula "${tex}": ${(error as Error).message}`);
      return "";
    }
  };
  const tryRich = (text: string): Rich => {
    try {
      return rich(text);
    } catch (error) {
      errors.push(`math in "${text.slice(0, 40)}": ${(error as Error).message}`);
      return text;
    }
  };

  const cite = (value: string | undefined) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) errors.push(`<Cite n="${value}"> isn't a source number`);
    refs.cites.push(n);
    return n;
  };
  const tools = { fail: (message: string) => void errors.push(message), cite };

  const jsx = (node: Jsx, block: boolean): Node[] => {
    const a = attrs(node);
    if (!a) return [];
    const name = node.name!;
    if (name in CONTAINERS) {
      return [{ t: CONTAINERS[name as keyof typeof CONTAINERS], ...(a.title && { title: a.title }), c: walk(node.children as RootContent[]) }];
    }
    switch (name) {
      case "Check":
        return [{ t: "check", q: tryRich(a.q ?? ""), a: tryRich(a.a ?? "") }];
      case "Term":
        refs.terms.push(a.id ?? "");
        return [{ t: "term", id: a.id ?? "", c: walk(node.children as RootContent[]) }];
      case "Formula":
        return [{ t: "math", html: tryMath(a.tex ?? "", block) }];
      case "Cite":
        return [{ t: "cite", n: cite(a.n) }];
      case "Chart": {
        const before = refs.cites.length;
        const chart = readChart(a, node.children as Block[], tools);
        if (refs.cites.length === before) refs.uncited.push(a.title ?? "");
        return chart ? [chart] : [];
      }
      case "Flow": {
        const flow = readFlow(a, node.children as Block[], tools);
        return flow ? [flow] : [];
      }
      default: {
        const src = a.src ?? "";
        refs.figures.push(src);
        const size = figureSize(src);
        if (!size) errors.push(`image ${src} must exist under public/content/ (png, jpg, webp, or avif)`);
        return [{ t: "figure", src, alt: a.alt ?? "", caption: a.caption, credit: a.credit ?? "", license: a.license ?? "", ...(size ?? { width: 1, height: 1 }) }];
      }
    }
  };

  function walk(nodes: (RootContent | PhrasingContent)[]): Node[] {
    return nodes.flatMap((node): Node[] => {
      switch (node.type as string) {
        case "text":
          return [{ t: "text", v: (node as { value: string }).value }];
        case "paragraph": {
          const kids = (node as { children: PhrasingContent[] }).children;
          // A component alone on its line is a block, not a paragraph holding a block.
          if (kids.length === 1 && (kids[0]!.type as string) === "mdxJsxTextElement") {
            const inner = kids[0] as unknown as Jsx;
            if (!["Term", "Cite"].includes(inner.name ?? "")) return jsx(inner, true);
          }
          return [{ t: "p", c: walk(kids) }];
        }
        case "heading": {
          const h = node as { depth: number; children: PhrasingContent[] };
          if (h.depth !== 2 && h.depth !== 3) errors.push("headings must be ## or ###");
          return [{ t: h.depth === 2 ? "h2" : "h3", c: walk(h.children) }];
        }
        case "list": {
          const list = node as { ordered?: boolean; children: RootContent[] };
          return [{ t: list.ordered ? "ol" : "ul", c: walk(list.children) }];
        }
        case "listItem": {
          const kids = walk((node as { children: RootContent[] }).children);
          return [{ t: "li", c: kids.flatMap((k) => (k.t === "p" && kids.filter((x) => x.t === "p").length === 1 ? k.c : [k])) }];
        }
        case "strong":
          return [{ t: "strong", c: walk((node as { children: PhrasingContent[] }).children) }];
        case "emphasis":
          return [{ t: "em", c: walk((node as { children: PhrasingContent[] }).children) }];
        case "inlineCode":
          return [{ t: "code", c: [{ t: "text", v: (node as { value: string }).value }] }];
        case "break":
          return [{ t: "br" }];
        case "table":
          return [
            {
              t: "table",
              c: (node as { children: { children: { children: PhrasingContent[] }[] }[] }).children.map((row, i) => ({
                t: "tr" as const,
                c: row.children.map((cell) => ({ t: i === 0 ? ("th" as const) : ("td" as const), c: walk(cell.children) })),
              })),
            },
          ];
        case "mdxJsxFlowElement":
          return jsx(node as unknown as Jsx, true);
        case "mdxJsxTextElement":
          return jsx(node as unknown as Jsx, false);
        case "blockquote":
          errors.push("blockquotes aren't used in notes");
          return [];
        default:
          errors.push(`"${node.type}" isn't allowed (no raw HTML, links, imports, or code)`);
          return [];
      }
    });
  }

  const body = walk(tree.children);
  return { body, errors, refs, plain: toPlain(body).replace(/\n{3,}/g, "\n\n").trim() };
}

/** Clean text with bullets, ready to paste into a document. */
export function toPlain(nodes: Node[], depth = 0, ordered = false): string {
  let index = 0;
  return nodes
    .map((n): string => {
      switch (n.t) {
        case "text":
          return n.v;
        case "br":
          return "\n";
        case "p":
          return toPlain(n.c, depth) + "\n\n";
        case "h2":
        case "h3":
          return "\n" + toPlain(n.c) + "\n\n";
        case "ul":
        case "ol":
          return (depth ? "\n" : "") + toPlain(n.c, depth + 1, n.t === "ol") + (depth ? "" : "\n");
        case "li":
          index++;
          return "  ".repeat(Math.max(depth - 1, 0)) + (ordered ? `${index}. ` : "• ") + toPlain(n.c, depth).trim() + "\n";
        case "table":
          return n.c.map((row) => toPlain([row])).join("\n") + "\n\n";
        case "tr":
          return n.c.map((cell) => toPlain([cell]).trim()).join(" | ");
        case "example":
          return (n.title ? `Worked example: ${n.title}` : "Worked example") + "\n" + toPlain(n.c);
        case "difference":
          return (n.title ? `Know the difference: ${n.title}` : "Know the difference") + "\n" + toPlain(n.c);
        case "teacher":
          return "Note: " + toPlain(n.c).trim() + "\n\n";
        case "check":
          return `Check yourself: ${richText(n.q)}\nAnswer: ${richText(n.a)}\n\n`;
        case "figure":
          return `[Image: ${n.alt}]\n\n`;
        case "chart": {
          const title = toPlain(n.title) + (n.unit ? ` (${n.unit})` : "");
          const rows = [n.columns, ...n.rows.map((row) => [row.label, ...row.values.map((v) => v.text)])];
          return [title, ...rows.map((row) => row.join(" | ")), ...(n.note ? [toPlain(n.note)] : [])].join("\n") + "\n\n";
        }
        case "flow":
          return [toPlain(n.title), ...n.steps.map((step, i) => `${i + 1}. ${toPlain(step)}`), ...(n.note ? [toPlain(n.note)] : [])].join("\n") + "\n\n";
        case "math":
          return richText([{ math: n.html }]);
        case "cite":
          return "";
        default:
          return toPlain(n.c, depth);
      }
    })
    .join("");
}
