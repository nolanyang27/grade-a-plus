// Every pair of color tokens the site uses, checked against WCAG AA in light and dark. Values come from globals.css.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");
type Tokens = Record<string, string>;
const tokens = (from: string): Tokens => {
  const start = css.indexOf(from);
  if (start < 0) throw new Error(`globals.css has no ${from}`);
  const block = css.slice(start + from.length, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1]!, m[2]!]),
  );
};
const light = tokens(":root {");
const dark = tokens(':root[data-theme="dark"] {');
const darkBySystem = tokens(':root:not([data-theme="light"]) {');

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
};
const mix = (a: number[], b: number[], amount: number) => a.map((v, i) => v * amount + b[i]! * (1 - amount));

const BACKGROUNDS = ["bg", "surface", "accent-soft"];
/** Text needs 4.5:1. Every text color is checked on every background, so a new combination is already covered. */
const TEXT = ["text", "muted", "accent", "danger"].flatMap((top) => BACKGROUNDS.map((under) => [top, under]));
/** Edges of fields and buttons, the focus ring, and filled bars need 3:1. `border` only divides, so it has no minimum. */
const SHAPES = [
  ...["control", "accent", "danger"].flatMap((top) => ["bg", "surface"].map((under) => [top, under])),
  ["accent", "accent-soft"],
  // A progress bar's fill against its track.
  ["accent", "border"],
];

describe.each([
  ["light", light],
  ["dark", dark],
])("%s colors", (_, theme) => {
  const ratio = (top: string, under: string) => contrast(channels(theme[top]!), channels(theme[under]!));

  it.each([...TEXT, ["on-accent", "accent"], ["bg", "text"]])("%s text on %s", (top, under) => {
    expect(ratio(top!, under!)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(SHAPES)("%s shape on %s", (top, under) => {
    expect(ratio(top!, under!)).toBeGreaterThanOrEqual(3);
  });
  it("text on a main button while the pointer is over it", () => {
    const [, percent] =
      /\.btn-primary:hover[^}]*background: color-mix\(in srgb, var\(--accent\) (\d+)%, var\(--text\)\)/.exec(
        css,
      )!;
    const button = mix(channels(theme.accent!), channels(theme.text!), Number(percent) / 100);
    expect(contrast(channels(theme["on-accent"]!), button)).toBeGreaterThanOrEqual(4.5);
  });
});

it("dark looks the same whether the system or the student chose it", () => {
  expect(Object.keys(dark).length).toBeGreaterThan(8);
  expect(darkBySystem).toEqual(dark);
});
