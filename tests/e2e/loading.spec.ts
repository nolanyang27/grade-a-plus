// Pages must hold still while they load on a slow connection. Pages come from tests/support/pages.ts.
import type { Page } from "@playwright/test";
import { expect, test } from "../support/e2e";
import { PAGES, pathOf } from "../support/pages";

/** Section 16.1 of the build spec. */
const LIMIT = 0.05;
/** Google's limit for a good page. With fonts held back a second, one line can still wrap differently on a phone. */
const LATE_FONTS = 0.1;

type Shift = { value: number; moved: string[] };

/** Adds up every jump, including ones right after a click, which the browser's own CLS score leaves out. */
async function watchShifts(page: Page) {
  await page.addInitScript(() => {
    const shifts: Shift[] = [];
    Object.assign(window, { shifts });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        sources: { node: Node | null }[];
      })[])
        shifts.push({
          value: entry.value,
          moved: entry.sources.map(({ node }) => {
            const el = node instanceof Element ? node : node?.parentElement;
            return `${el?.tagName.toLowerCase()}.${el?.className}`.slice(0, 60);
          }),
        });
    }).observe({ type: "layout-shift", buffered: true });
  });
}
const shiftsIn = (page: Page) =>
  page.evaluate(() => {
    const { shifts } = window as unknown as { shifts: Shift[] };
    return { total: shifts.reduce((sum, s) => sum + s.value, 0), shifts };
  });

/** Slow 4G, with fonts held back so every page is first drawn in its fallback font. */
async function slowDown(page: Page) {
  const network = await page.context().newCDPSession(page);
  await network.send("Network.enable");
  await network.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await page.route(/\.woff2$/, async (route) => {
    await new Promise((wait) => setTimeout(wait, 1000));
    await route.continue();
  });
}

test("nothing jumps while a page loads slowly", async ({ page, student }) => {
  test.setTimeout(240_000);
  await watchShifts(page);
  await slowDown(page);
  const cookies = await page.context().cookies();
  for (const visit of PAGES) {
    await page.context().clearCookies();
    if (!visit.signedOut) await page.context().addCookies(cookies);
    await page.goto(await pathOf(visit, student));
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const { total, shifts } = await shiftsIn(page);
    test.info().annotations.push({ type: visit.name, description: total.toFixed(4) });
    expect.soft(total, `${visit.name}: ${JSON.stringify(shifts)}`).toBeLessThan(LATE_FONTS);
  }
});

test("nothing jumps between pages of the site", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await watchShifts(page);
  await slowDown(page);
  await page.goto("/c/sample-course");
  await page.waitForLoadState("networkidle");
  const steps: [string, () => Promise<void>][] = [
    ["course to unit", () => page.getByRole("link", { name: /^Unit 1/ }).click()],
    ["Learn to Practice", () => page.getByRole("link", { name: "Practice", exact: true }).click()],
    ["Practice to a start card", () => page.getByRole("link", { name: "Take the test" }).click()],
    ["unit to Leaderboard", () => page.getByRole("link", { name: "Leaderboard", exact: true }).click()],
  ];
  for (const [name, go] of steps) {
    const from = page.url();
    const before = (await shiftsIn(page)).shifts.length;
    await go();
    await expect(page).not.toHaveURL(from);
    await page.waitForTimeout(500);
    await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const mine = (await shiftsIn(page)).shifts.slice(before);
    const total = mine.reduce((sum, s) => sum + s.value, 0);
    test.info().annotations.push({ type: name, description: total.toFixed(4) });
    expect.soft(total, `${name}: ${JSON.stringify(mine)}`).toBeLessThan(LIMIT);
  }
});
