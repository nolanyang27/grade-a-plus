import { expect, test } from "vitest";
import { progressAt, sectionAt } from "@/lib/learning/reading";

test("progress runs from the first section to the end of the last, and never past either", () => {
  expect([0, 100, 350, 600, 900].map((y) => progressAt(y, 100, 600))).toEqual([0, 0, 0.5, 1, 1]);
});

test("short sections below the fold still start empty and end full", () => {
  expect([0, 100, 200].map((y) => progressAt(y, 300, 200))).toEqual([0, 0.5, 1]);
});

test("a page that fits on the screen counts as read", () => expect(progressAt(0, 300, -50)).toBe(1));

test("you're in a section from its heading until the next one", () => {
  const at = (y: number) => sectionAt(y, [100, 400, 900], 1000);
  expect([0, 100, 398, 399, 899, 1000].map(at)).toEqual([0, 0, 1, 1, 2, 2]);
  expect(at(390)).toBe(0);
});

test("short sections at the bottom each get a turn, and the last one is current at the end", () => {
  const at = (y: number) => sectionAt(y, [100, 400, 1100, 1200], 1000);
  expect([400, 590, 600, 790, 800, 1000].map(at)).toEqual([1, 1, 2, 2, 3, 3]);
});

test("a page that can't scroll starts at the first section", () =>
  expect(sectionAt(0, [100, 200], 0)).toBe(0));
