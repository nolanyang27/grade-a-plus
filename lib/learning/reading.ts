/** How far through the sections the page is, from 0 to 1. `end` is where the last one's end comes into view. */
export const progressAt = (y: number, start: number, end: number) =>
  end <= start ? 1 : Math.min(1, Math.max(0, (y - start) / (end - start)));

/**
 * Which section the reader is in. `starts` is how far the page scrolls to bring each heading to the top, and `max` is
 * as far as it goes. Headings near the bottom can't reach the top, so they share what's left of the scroll.
 */
export function sectionAt(y: number, starts: number[], max: number): number {
  const stuck = starts.findIndex((s) => s > max);
  const from = stuck < 0 ? starts.length : stuck;
  const base = Math.max(0, starts[from - 1] ?? 0);
  const share = (max - base) / (starts.length - from + 1);
  const reached = starts.map((s, i) => (i < from ? s : base + share * (i - from + 1)));
  // Browsers round where they land.
  return max <= 0
    ? 0
    : Math.max(
        0,
        reached.findLastIndex((s) => s <= y + 2),
      );
}
