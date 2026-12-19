import { describe, expect, it } from "vitest";
import { nextReviews, rateCard, sortDeck, wait } from "@/lib/learning/cards";

const now = new Date("2026-12-19T18:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe("scheduling", () => {
  it("shows longer waits for better answers on a new card", async () =>
    expect(await nextReviews(null, now)).toEqual(["10m", "15m", "2d", "8d"]));
  it("the button label matches what saving does", async () => {
    let row = await rateCard(null, 3, now);
    for (let i = 1; i < 6; i++) {
      const at = new Date(row.due);
      const labels = await nextReviews(row, at);
      for (const g of [1, 2, 3, 4])
        expect(wait(Date.parse((await rateCard(row, g, at)).due) - at.getTime())).toBe(labels[g - 1]);
      row = await rateCard(row, 3, at);
      expect(row.reps).toBe(i + 1);
    }
    expect(Date.parse(row.due) - Date.parse(row.last_review!)).toBeGreaterThan(30 * 86_400_000);
  });
  it("forgetting a known card brings it back in minutes and counts a lapse", async () => {
    const known = await rateCard(await rateCard(null, 3, now), 3, days(2));
    const forgot = await rateCard(known, 1, days(20));
    expect(Date.parse(forgot.due) - days(20).getTime()).toBe(600_000);
    expect(forgot.lapses).toBe(1);
    const again = await rateCard(forgot, 3, new Date(forgot.due));
    expect(Date.parse(again.due) - Date.parse(forgot.due)).toBeGreaterThanOrEqual(86_400_000);
  });
  it("gives the same result after a trip through the database", async () => {
    const row = await rateCard(null, 2, now);
    const stored = { ...row, due: row.due.replace("Z", "+00:00"), stability: Math.fround(row.stability) };
    expect((await rateCard(stored, 3, days(1))).due).toBe((await rateCard(row, 3, days(1))).due);
  });
});

it("labels waits", () =>
  expect([0, 600_000, 3 * 3_600_000, 86_400_000, 90 * 86_400_000, 500 * 86_400_000].map(wait)).toEqual([
    "1m",
    "10m",
    "3h",
    "1d",
    "3mo",
    "1.4y",
  ]));

it("sorts a deck into due, new, and later", () => {
  const deck = sortDeck(
    ["new", "late", "later", "due"].map((id) => ({ id })),
    { due: days(-1).toISOString(), late: days(-5).toISOString(), later: days(3).toISOString() },
    now.getTime(),
  );
  expect(deck.due.map((c) => c.id)).toEqual(["late", "due"]);
  expect(deck.fresh.map((c) => c.id)).toEqual(["new"]);
  expect(deck.nextDue).toBe("3d");
});
