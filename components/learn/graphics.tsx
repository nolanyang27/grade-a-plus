// Charts and flows for the notes. All drawn on the server, with no script. SVG rather than CSS backgrounds, because
// browsers leave backgrounds out when printing.
import { ArrowDown, ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { LABEL_OFFSET, PLOT_HEIGHT, plotLine } from "@/lib/content/chart-labels";
import type { Chart, Flow, Line } from "@/lib/content/types";

type Draw = (line: Line) => ReactNode;

function Figure({
  title,
  unit,
  note,
  draw,
  children,
}: {
  title: Line;
  unit?: string;
  note?: Line;
  draw: Draw;
  children: ReactNode;
}) {
  return (
    <figure className="text-15 @container relative my-8 font-sans">
      <figcaption>
        <span className="block font-semibold">{draw(title)}</span>
        {unit && <span className="text-13 text-muted block">{unit[0]!.toUpperCase() + unit.slice(1)}</span>}
      </figcaption>
      {children}
      {note && <p className="text-13 text-muted !mt-3 !mb-0">{draw(note)}</p>}
    </figure>
  );
}

/** The second column is an outline or a dashed line, so the two can be told apart in gray, in print, and in high contrast. */
const BARS = ["fill-text stroke-text", "fill-bg stroke-text"];
const LINES = ["stroke-text", "stroke-muted [stroke-dasharray:5_4]"];
const DOTS = ["fill-text stroke-text", "fill-bg stroke-muted"];

function Key({ names, kind }: { names: string[]; kind: Chart["kind"] }) {
  return (
    <div className="text-13 mt-3 flex flex-wrap gap-x-5 gap-y-1">
      {names.map((name, s) => (
        <span key={s} className="flex items-center gap-2">
          <svg width={kind === "bar" ? 12 : 24} height="12" className="shrink-0">
            {kind === "bar" ? (
              <rect x="0.5" y="0.5" width="11" height="11" className={BARS[s]} />
            ) : (
              <>
                <line x1="0" x2="24" y1="6" y2="6" strokeWidth="2" className={LINES[s]} />
                <circle cx="12" cy="6" r="4" strokeWidth="2" className={DOTS[s]} />
              </>
            )}
          </svg>
          {name}
        </span>
      ))}
    </div>
  );
}

/** Numbers need a name ("Minutes"), and so do ranges like 10–20. Years and words explain themselves. */
const rowsName = ({ columns: [name = ""], rows }: Chart) =>
  !/^(year|decade)s?$/i.test(name) && rows.some((row) => /^[^a-z]*$/i.test(row.label)) ? name : undefined;

function Bars({ rows, name }: { rows: Chart["rows"]; name?: string }) {
  const values = rows.flatMap((row) => row.values);
  const max = Math.max(...values.map((v) => v.n));
  const longest = Math.max(...values.map((v) => v.text.length));
  return (
    <div className="mt-3 grid grid-cols-[fit-content(38%)_minmax(0,1fr)] gap-x-3">
      {name && (
        <div aria-hidden className="text-13 text-muted col-start-1 pb-1 break-words">
          {name}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={i} className="contents">
          <div className="text-13 col-start-1 self-center break-words">{row.label}</div>
          {/* Room on the right for the longest number, so it never runs off a phone. */}
          <div
            className="num text-13 border-control flex flex-col gap-1 border-l py-1.5"
            style={{ paddingRight: `calc(${longest}ch + 8px)` }}
          >
            {row.values.map((v, s) => (
              <svg key={s} width="100%" height={row.values.length > 1 ? 14 : 20} className="overflow-visible">
                <rect
                  y="0.5"
                  width={`${(v.n / max) * 100}%`}
                  height={row.values.length > 1 ? 13 : 19}
                  className={BARS[s]}
                />
                <text x={`${(v.n / max) * 100}%`} y="50%" dx="7" dy="0.35em" className="fill-text">
                  {v.text}
                </text>
              </svg>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Lines({ plot }: { plot: ReturnType<typeof plotLine> }) {
  return (
    <div className="num text-13 mt-8 pb-7" style={{ paddingInline: `calc(${plot.pad}ch + 4px)` }}>
      <svg width="100%" height={PLOT_HEIGHT} className="block overflow-visible">
        <line x1="0" x2="100%" y1="100%" y2="100%" className="stroke-control" />
        <text x="0" y="100%" dx="-10" dy="0.35em" textAnchor="end" className="fill-muted">
          0
        </text>
        {plot.ticks.map(
          (tick, i) =>
            tick.shown && (
              <text key={i} x={`${tick.x}%`} y="100%" dy="22" textAnchor="middle" className="fill-text">
                {tick.label}
              </text>
            ),
        )}
        {plot.lines.map((line, s) =>
          line
            .slice(1)
            .map((to, i) => (
              <line
                key={`${s}-${i}`}
                x1={`${line[i]!.x}%`}
                y1={`${line[i]!.y}%`}
                x2={`${to.x}%`}
                y2={`${to.y}%`}
                strokeWidth="2"
                strokeLinecap="round"
                className={LINES[s]}
              />
            )),
        )}
        {plot.lines.map((line, s) =>
          line.map((p, i) => (
            <circle
              key={`${s}-${i}`}
              cx={`${p.x}%`}
              cy={`${p.y}%`}
              r="4"
              strokeWidth="2"
              className={DOTS[s]}
            />
          )),
        )}
        {/* Last, with an outline in the page color, so a line never runs through a number. */}
        {plot.lines.flat().map(
          (p, i) =>
            p.side && (
              <text
                key={i}
                x={`${p.x}%`}
                y={`${p.y}%`}
                dy={p.side === "above" ? -LABEL_OFFSET + 5 : LABEL_OFFSET + 5}
                textAnchor="middle"
                strokeWidth="4"
                paintOrder="stroke"
                className="fill-text stroke-bg"
              >
                {p.text}
              </text>
            ),
        )}
      </svg>
    </div>
  );
}

export function ChartFigure({ chart, draw }: { chart: Chart; draw: Draw }) {
  const { kind, title, unit, alt, columns, rows, note } = chart;
  const plot = kind === "line" ? plotLine(rows) : null;
  const names = columns.slice(1);
  const name = rowsName(chart);
  return (
    <Figure title={title} unit={unit ?? (names.length === 1 ? names[0] : undefined)} note={note} draw={draw}>
      <div role="img" aria-label={alt}>
        {names.length > 1 && <Key names={names} kind={kind} />}
        {plot ? <Lines plot={plot} /> : <Bars rows={rows} name={name} />}
        {plot && name && (
          <p aria-hidden className="text-13 text-muted !my-0 text-center">
            {name}
          </p>
        )}
      </div>
      {/* The same numbers for screen readers and paper. Everyone sees them when they don't all fit on the chart. */}
      <div className={plot && !plot.complete ? "mt-4" : "sr-only print:not-sr-only print:!mt-4"}>
        <table className="text-13 w-full border-collapse">
          <thead>
            <tr>
              {columns.map((name, i) => (
                <th key={i} scope="col" className={`border-b py-1.5 ${i ? "pl-4 text-right" : "text-left"}`}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row" className="border-b py-1.5 text-left font-normal">
                  {row.label}
                </th>
                {row.values.map((v, s) => (
                  <td key={s} className="num border-b py-1.5 pl-4 text-right">
                    {v.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Figure>
  );
}

export function FlowFigure({ flow, draw }: { flow: Flow; draw: Draw }) {
  // Three short steps fit side by side. More than that would be thin columns of broken lines.
  const longest = Math.max(
    ...flow.steps.map((step) => step.reduce((sum, part) => sum + (part.t === "text" ? part.v.length : 0), 0)),
  );
  const across = flow.steps.length === 3 && longest <= 90;
  return (
    <Figure title={flow.title} note={flow.note} draw={draw}>
      <ol
        role="list"
        className={`!mt-3 !mb-0 flex !list-none flex-col gap-8 !p-0 ${across ? "@xl:flex-row" : ""}`}
      >
        {flow.steps.map((step, i) => (
          <li
            key={i}
            className={`rounded-card border-control relative !m-0 border px-4 py-3 ${across ? "@xl:min-w-0 @xl:flex-1" : ""}`}
          >
            {/* In the middle of the gap before this step. */}
            {i > 0 && (
              <span
                aria-hidden
                className={`text-muted absolute -top-[26px] left-1/2 -translate-x-1/2 ${across ? "@xl:top-1/2 @xl:-left-[26px] @xl:translate-x-0 @xl:-translate-y-1/2" : ""}`}
              >
                <ArrowDown size={18} strokeWidth={1.5} className={across ? "@xl:hidden" : ""} />
                {across && <ArrowRight size={18} strokeWidth={1.5} className="hidden @xl:block" />}
              </span>
            )}
            {draw(step)}
          </li>
        ))}
      </ol>
    </Figure>
  );
}
