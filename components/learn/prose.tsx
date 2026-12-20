import { getImageProps } from "next/image";
import { Fragment, type ReactNode } from "react";
import { ChartFigure, FlowFigure } from "@/components/learn/graphics";
import { Popover } from "@/components/ui/popover";
import type { Node, Rich, Term } from "@/lib/content/types";

/** MathML comes from KaTeX at build time, from files in this repo. It never contains student text. */
const MathMl = ({ html }: { html: string }) => <span dangerouslySetInnerHTML={{ __html: html }} />;

export const RichText = ({ value }: { value: Rich }) =>
  typeof value === "string"
    ? value
    : value.map((part, i) =>
        typeof part === "string" ? <Fragment key={i}>{part}</Fragment> : <MathMl key={i} html={part.math} />,
      );

export function Reveal({ question, children }: { question: ReactNode; children: ReactNode }) {
  return (
    <details className="group text-15 my-3 border-y py-1 font-sans [&+&]:-mt-3 [&+&]:border-t-0">
      <summary className="flex min-h-11 list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
        <span>{question}</span>
        <span className="no-print text-13 text-muted shrink-0 group-open:hidden">Show answer</span>
      </summary>
      <div className="text-muted pb-3">{children}</div>
    </details>
  );
}

const Labeled = ({
  kind,
  label,
  title,
  children,
}: {
  kind: string;
  label: string;
  title?: string;
  children: ReactNode;
}) => (
  <section className={`my-8 ${kind}`}>
    <h3 className="!mt-0">
      {label}
      {title && `: ${title}`}
    </h3>
    {children}
  </section>
);

export function Prose({ nodes, terms }: { nodes: Node[]; terms: Term[] }) {
  const draw = (list: Node[]): ReactNode => list.map((n, i) => <Fragment key={i}>{one(n)}</Fragment>);
  const one = (n: Node): ReactNode => {
    switch (n.t) {
      case "text":
        return n.v;
      case "br":
        return <br />;
      case "p":
      case "h2":
      case "h3":
      case "ul":
      case "ol":
      case "li":
      case "strong":
      case "em":
      case "code": {
        const Tag = n.t;
        return <Tag>{draw(n.c)}</Tag>;
      }
      case "table": {
        const [head, ...rows] = n.c as Extract<Node, { c: Node[] }>[];
        const cells = (row: Extract<Node, { c: Node[] }>, header: boolean) =>
          row.c.map((cell, i) => {
            const body = draw((cell as Extract<Node, { c: Node[] }>).c);
            const first = i === 0 && !header;
            const Tag = header || first ? "th" : "td";
            return (
              <Tag
                key={i}
                scope={header ? "col" : first ? "row" : undefined}
                className="border-b py-2 pr-5 text-left align-top last:pr-0"
              >
                {body}
              </Tag>
            );
          });
        return (
          <div className="my-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
            <table className="text-15 w-full min-w-[28rem] border-collapse font-sans">
              <thead>
                <tr>{head && cells(head, true)}</tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>{cells(row, false)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case "tip":
        return (
          <aside aria-label="Exam tip" className="border-accent my-6 border-l-2 pl-4">
            <p className="text-15 !my-0 font-sans font-semibold">Exam tip</p>
            <div className="[&>p]:!my-1">{draw(n.c)}</div>
          </aside>
        );
      case "mistakes":
        return (
          <Labeled kind={n.t} label="Common mistakes">
            {draw(n.c)}
          </Labeled>
        );
      case "example":
        return (
          <Labeled kind={n.t} label="Worked example" title={n.title}>
            {draw(n.c)}
          </Labeled>
        );
      case "difference":
        return (
          <Labeled kind={n.t} label="Know the difference" title={n.title}>
            {draw(n.c)}
          </Labeled>
        );
      case "teacher":
        return (
          <aside aria-label="Note" className="text-muted my-6 border-l-2 pl-4 [&>p]:!my-1">
            {draw(n.c)}
          </aside>
        );
      case "check":
        return (
          <Reveal question={<RichText value={n.q} />}>
            <RichText value={n.a} />
          </Reveal>
        );
      case "term": {
        const term = terms.find((t) => t.slug === n.id);
        if (!term) return draw(n.c);
        return (
          <Popover
            trigger={draw(n.c)}
            className="decoration-control cursor-help text-left font-semibold underline decoration-dotted underline-offset-4"
          >
            <span className="block font-semibold">{term.term}</span>
            <span className="mt-1 block">{term.definition}</span>
            <span className="text-muted mt-2 block">{term.whyItMatters}</span>
          </Popover>
        );
      }
      case "figure": {
        // The same sizes and formats as <Image>, without its script.
        const { props } = getImageProps({
          src: n.src,
          alt: n.alt,
          width: n.width,
          height: n.height,
          sizes: "(min-width: 768px) 640px, 100vw",
        });
        return (
          <figure className="my-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img {...props} alt={n.alt} className="rounded-card h-auto w-full border" />
            <figcaption className="text-13 text-muted mt-2 font-sans">
              {n.caption} {n.credit} ({n.license})
            </figcaption>
          </figure>
        );
      }
      case "chart":
        return <ChartFigure chart={n} draw={draw} />;
      case "flow":
        return <FlowFigure flow={n} draw={draw} />;
      case "math":
        return <MathMl html={n.html} />;
      case "cite":
        return (
          <sup>
            <a href={`#source-${n.n}`} aria-label={`Source ${n.n}`}>
              {n.n}
            </a>
          </sup>
        );
      default:
        return null;
    }
  };
  return draw(nodes);
}
