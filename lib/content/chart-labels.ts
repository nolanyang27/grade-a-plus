// Decides where the labels on a line chart go. Positions are percentages, so the server can draw a chart that fits any
// screen. They're tested against a 320px phone, the narrowest case: a label that fits there fits everywhere.
import { placeOf } from "./graphics";
import type { Chart } from "./types";

export const PLOT_HEIGHT = 180;
const PHONE = 280;
const CHARACTER = 8;
const LABEL_HEIGHT = 16;
/** From a dot's center to the middle of its label. */
export const LABEL_OFFSET = 16;

type Point = { x: number; y: number };
type Box = { left: number; right: number; top: number; bottom: number };
export type PlotPoint = Point & { text: string; /** Undefined when there's no room. */ side?: "above" | "below" };
export type Plot = { pad: number; lines: PlotPoint[][]; ticks: { x: number; label: string; shown: boolean }[]; complete: boolean };

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const around = (x: number, y: number, characters: number): Box => {
  const half = (characters * CHARACTER) / 2 + 2;
  return { left: x - half, right: x + half, top: y - LABEL_HEIGHT / 2, bottom: y + LABEL_HEIGHT / 2 };
};

export function plotLine(rows: Chart["rows"]): Plot {
  const longest = Math.max(...rows.flatMap((row) => [row.label, ...row.values.map((v) => v.text)]).map((text) => text.length));
  const width = PHONE - longest * CHARACTER;
  const px = (p: Point): Point => ({ x: (p.x / 100) * width, y: (p.y / 100) * PLOT_HEIGHT });
  const max = Math.max(...rows.flatMap((row) => row.values.map((v) => v.n)));

  // Years and other numbers are spaced by how far apart they are. Words are spaced evenly.
  const places = rows.map((row) => placeOf(row.label));
  const [first, last] = [places[0], places.at(-1)];
  const numbered = places.every((p) => p !== null) && last! > first!;
  const xs = rows.map((_, i) => (numbered ? ((places[i]! - first!) / (last! - first!)) * 100 : (i / (rows.length - 1)) * 100));
  const lines: PlotPoint[][] = rows[0]!.values.map((_, s) => rows.map((row, i) => ({ x: xs[i]!, y: 100 - (row.values[s]!.n / max) * 100, text: row.values[s]!.text })));

  // The ends matter most, so they get the first pick of the space.
  const order = [0, rows.length - 1, ...rows.slice(1, -1).map((_, i) => i + 1)];
  const dots = lines.flat().map((p) => around(px(p).x, px(p).y, 1));
  /** How much of any line a label would sit on. */
  const covered = (box: Box) =>
    lines.reduce((sum, line) => {
      const steps = line.slice(1).flatMap((to, i) =>
        Array.from({ length: 21 }, (_, k) => {
          const [a, b] = [px(line[i]!), px(to)];
          return { x: a.x + ((b.x - a.x) * k) / 20, y: a.y + ((b.y - a.y) * k) / 20 };
        }),
      );
      return sum + steps.filter((p) => p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom).length;
    }, 0);

  // The 0 sits to the left of the bottom line.
  const taken: Box[] = [around(-14, PLOT_HEIGHT, 1)];
  for (const i of order) {
    const here = lines.map((line) => line[i]!).sort((a, b) => a.y - b.y);
    here.forEach((point, rank) => {
      const { x, y } = px(point);
      const sides = (rank ? (["below", "above"] as const) : (["above", "below"] as const))
        .map((side) => ({ side, box: around(x, y + (side === "above" ? -LABEL_OFFSET : LABEL_OFFSET), point.text.length) }))
        .filter(({ box }) => box.bottom <= PLOT_HEIGHT && ![...taken, ...dots].some((other) => overlap(box, other)))
        .sort((a, b) => covered(a.box) - covered(b.box));
      if (!sides[0]) return;
      point.side = sides[0].side;
      taken.push(sides[0].box);
    });
  }

  const shown: Box[] = [];
  const ticks = rows.map((row, i) => ({ x: xs[i]!, label: row.label, shown: false }));
  for (const i of order) {
    const box = around((xs[i]! / 100) * width, 0, ticks[i]!.label.length);
    if (shown.some((other) => overlap(box, other))) continue;
    ticks[i]!.shown = true;
    shown.push(box);
  }
  return { pad: longest / 2, lines, ticks, complete: ticks.every((t) => t.shown) && lines.flat().every((p) => p.side) };
}
