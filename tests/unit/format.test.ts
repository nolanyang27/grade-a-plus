import { expect, it } from "vitest";
import { daysToMonday, topicName } from "@/lib/format";

it("puts a colon after a number with words in it", () => {
  expect(topicName({ number: "6.3", title: "Labor" })).toBe("6.3 Labor");
  expect(topicName({ number: "Chapter 5", title: "The creature wakes" })).toBe(
    "Chapter 5: The creature wakes",
  );
  expect(topicName({ number: "Letters 1–4", title: "Walton sails north" })).toBe(
    "Letters 1–4: Walton sails north",
  );
});

it("counts the days left in the week, with Sunday as the last", () => {
  expect(["2026-12-21", "2026-12-22", "2026-12-26", "2026-12-27"].map(daysToMonday)).toEqual([7, 6, 2, 1]);
});
