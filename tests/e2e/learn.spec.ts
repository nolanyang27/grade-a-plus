// The study guide, and the panel (a slim bar on a phone) that shows where you are on a Learn page.
import type { Page } from "@playwright/test";
import { richText } from "../../lib/content/guide";
import { expect, expectAccessible, test } from "../support/e2e";
import sample from "../support/sample";

const unit = sample.units[0]!;
const LEARN = `/c/${sample.id}/${unit.slug}/learn`;
const TOPIC = `${LEARN}/1-2-river-compact`;

const isPhone = () => test.info().project.name === "phone";
const panel = (page: Page) => page.getByRole("navigation", { name: "On this page" });
const menu = (page: Page) => page.locator(".learn summary").first();
const open = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
};
const scrollPage = (page: Page, share: number) =>
  page.evaluate((s) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * s), share);
/** The section marked as current, whether or not a phone's list is open. */
const current = (page: Page) => page.locator('.learn [aria-current="location"]').first();
/** How full the bar is, from what's drawn. */
const filled = (page: Page) =>
  page.evaluate(() => {
    const bar = [...document.querySelectorAll(".reading-progress")].find((b) => b.checkVisibility())!;
    return bar.getBoundingClientRect().width / bar.parentElement!.getBoundingClientRect().width;
  });
/** Nothing sticky covers the heading, and it's on the screen. */
const inView = (page: Page, id: string) =>
  page.evaluate((id) => {
    const box = document.getElementById(id)!.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + 4, box.top + 4);
    return document.getElementById(id)!.contains(hit);
  }, id);

test("the study guide covers the whole unit on one page", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await open(page, LEARN);
  await expect(page.getByRole("heading", { level: 1, name: "Study guide" })).toBeVisible();
  for (const t of unit.topics) {
    await expect(page.getByRole("heading", { level: 2, name: `${t.number} ${t.title}` })).toBeVisible();
    await expect(page.getByText(richText(t.points![0]!), { exact: true })).toBeVisible();
  }
  const article = page.getByRole("article");
  for (const t of unit.terms)
    await expect(article.getByText(richText(t.definition), { exact: true }), t.term).toHaveCount(
      t.mustKnow ? 1 : 0,
    );
  // Every event is there to read, with nothing to click.
  for (const e of unit.timeline) await expect(article.getByText(e.label, { exact: true })).toBeVisible();
  // Source numbers point to a list this page doesn't have.
  await expect(article.locator('a[href^="#source"]')).toHaveCount(0);
});

test("a student can open a topic from the guide and come back to the same place", async ({
  page,
  student,
}) => {
  expect(student.id).toBeTruthy();
  await open(page, LEARN);
  await page.getByRole("link", { name: "Full notes for The Lantern Strike" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1.3 The Lantern Strike");
  await page.getByRole("link", { name: "Back to study guide" }).click();
  await expect(page).toHaveURL(`${LEARN}#1-3-lantern-strike`);
  await expect(current(page)).toHaveText("1.3 The Lantern Strike");
  expect(await inView(page, "1-3-lantern-strike")).toBe(true);
});

test("every section can be jumped to, and its heading isn't covered", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  for (const path of [LEARN, TOPIC]) {
    await open(page, path);
    const links = await page
      .locator(".section-list a")
      .evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute("href")!))]);
    expect(links.length).toBeGreaterThan(4);
    for (const href of links) {
      if (isPhone()) await menu(page).click();
      await panel(page).locator(`a[href="${href}"]`).click();
      await expect(panel(page)).toHaveCount(isPhone() ? 0 : 1);
      await expect(current(page)).toHaveAttribute("href", href);
      await expect.poll(() => inView(page, href.slice(1)), href).toBe(true);
    }
    // The same address works when it's opened fresh.
    await open(page, `${path}${links[2]}`);
    await expect(current(page)).toHaveAttribute("href", links[2]!);
    expect(await inView(page, links[2]!.slice(1))).toBe(true);
  }
});

test("the bar fills with the page, and the current section follows", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await open(page, LEARN);
  expect(await filled(page)).toBeLessThan(0.02);
  await expect(current(page)).toHaveText("The big picture");
  const seen: number[] = [];
  for (const share of [0.25, 0.5, 0.75]) {
    await scrollPage(page, share);
    await expect.poll(() => filled(page)).toBeGreaterThan((seen.at(-1) ?? 0) + 0.02);
    seen.push(await filled(page));
  }
  await scrollPage(page, 1);
  await expect.poll(() => filled(page)).toBeCloseTo(1, 2);
  await expect(current(page)).toHaveText("1.4 The Union of Veldra");
  await expectAccessible(page);
});

test("with less motion the bar is in the same place, without easing", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await open(page, LEARN);
  const runs = () =>
    page
      .locator(".reading-progress")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
  expect(await runs()).toBe("fill");
  for (const share of [0.3, 0.6, 1]) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await scrollPage(page, share);
    await page.waitForTimeout(100);
    const eased = await filled(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await runs()).toBe("none");
    expect(Math.abs((await filled(page)) - eased), `at ${share}`).toBeLessThan(0.01);
  }
});

test("a long list keeps the current section in view without moving the page", async ({ page, student }) => {
  test.skip(isPhone(), "The panel beside the text is for wide screens.");
  expect(student.id).toBeTruthy();
  await page.setViewportSize({ width: 1280, height: 440 });
  await open(page, LEARN);
  await scrollPage(page, 1);
  await expect(current(page)).toHaveText("1.4 The Union of Veldra");
  const y = await page.evaluate(() => scrollY);
  await expect
    .poll(() =>
      panel(page).evaluate((nav) => {
        const list = nav.querySelector(".section-list")!.getBoundingClientRect();
        const row = nav.querySelector('[aria-current="location"]')!.getBoundingClientRect();
        return list.height > 0 && row.top >= list.top && row.bottom <= list.bottom + 1;
      }),
    )
    .toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

test("the phone's list works with only the keyboard", async ({ page, student }) => {
  test.skip(!isPhone(), "Wide screens show the list all the time.");
  expect(student.id).toBeTruthy();
  await open(page, TOPIC);
  await menu(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(menu(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await panel(page).getByRole("link", { name: "The fix" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveCount(0);
  await expect(menu(page)).toContainText("The fix");
  // Tab carries on from the section, not from the top of the page.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("article"))).toBe(true);
});

test("the links work before the page's own script has loaded", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  await page.goto(TOPIC);
  if (isPhone()) await menu(page).click();
  await panel(page).getByRole("link", { name: "The fix" }).click();
  await expect(page).toHaveURL(/#s_the-fix$/);
  // Without its script, the phone's list stays open over the text.
  if (!isPhone()) await expect.poll(() => inView(page, "s_the-fix")).toBe(true);
});

test("print leaves out the panel and keeps the timeline", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await open(page, LEARN);
  await page.emulateMedia({ media: "print" });
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(".reading-progress").first()).toBeHidden();
  await expect(page.getByText("The River Compact sets one toll")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Full notes/ })).toHaveCount(0);
});
