// Charts and flows on Learn pages, in the sample course.
import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "../support/e2e";

const BARS = "/c/sample-course/u1/learn/1-2-river-compact";
const FLOW = "/c/sample-course/u1/learn/1-3-lantern-strike";
const LINES = "/c/sample-course/u2/learn/2-2-reaction-rates";

const css = (page: Page, selector: string, property: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);

for (const colorScheme of ["light", "dark"] as const)
  test(`charts and flows are accessible and fit the screen in ${colorScheme}`, async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.emulateMedia({ colorScheme });
    for (const path of [BARS, FLOW, LINES]) {
      await page.goto(path);
      await expect(page.locator(".reading figure")).toBeVisible();
      await expectAccessible(page);
      for (const width of [page.viewportSize()!.width, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(extra, `${path} at ${width}px`).toBe(0);
      }
      await page.setViewportSize({ width: test.info().project.name === "phone" ? 375 : 1280, height: 800 });
    }
  });

test("a screen reader gets the description and the numbers", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto(BARS);
  const chart = page.getByRole("figure", { name: "Salt shipped on the Osk" });
  await expect(chart.getByRole("img", { name: /nearly stop after the last one/ })).toBeVisible();
  await expect(chart.getByRole("row", { name: "1728 610" })).toHaveCount(1);
  await expect(chart.locator("svg text")).toHaveText(["900", "610", "40"]);
  await chart.getByRole("link", { name: "Source 1" }).click();
  await expect(page).toHaveURL(/#source-1$/);
});

test("a line chart names its bottom axis on screen and in print, once for a screen reader", async ({
  page,
  student,
}) => {
  expect(student.id).toBeTruthy();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(LINES);
  const chart = page.getByRole("figure", { name: "Veldrite left after heating" });
  const axis = chart.locator("[role=img] > p");
  await expect(axis).toHaveText("Minutes");
  await expect(axis).toBeVisible();
  await expect(chart.getByRole("paragraph")).toHaveCount(0);
  await expect(chart.getByRole("columnheader", { name: "Minutes" })).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  await expect(axis).toBeVisible();
});

test("steps go across on a wide screen and down on a phone", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto(FLOW);
  const steps = page.getByRole("figure", { name: "Why the councils gave in" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  const [first, second] = [(await steps.nth(0).boundingBox())!, (await steps.nth(1).boundingBox())!];
  if (test.info().project.name === "phone") expect(second.y).toBeGreaterThan(first.y + first.height);
  else expect(second.x).toBeGreaterThan(first.x + first.width);
});

test("bars show in high contrast, and dark mode prints dark on white with the table", async ({
  page,
  student,
}) => {
  expect(student.id).toBeTruthy();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    await page.goto(BARS);
    expect(await css(page, "figure rect", "fill")).not.toBe(await css(page, "body", "background-color"));
  }
  // The page arrives hidden behind its loading screen, so wait until it shows.
  await expect(page.locator(".reading figure")).toBeVisible();
  await page.emulateMedia({ forcedColors: "none", colorScheme: "dark", media: "print" });
  expect(await css(page, "figure rect", "fill")).toBe("rgb(0, 0, 0)");
  expect(await css(page, ".reading", "color")).toBe("rgb(0, 0, 0)");
  expect((await page.locator("figure table").boundingBox())!.width).toBeGreaterThan(200);
});
