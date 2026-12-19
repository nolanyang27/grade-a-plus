// What axe can't see: keyboard use, zoom, motion, high-contrast mode, headings, and titles. Pages come from
// tests/support/pages.ts.
import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "../support/e2e";
import type { TestUser } from "../support/local";
import { PAGES, pathOf, startedQuiz } from "../support/pages";

const desktopOnly = () =>
  test.skip(test.info().project.name !== "desktop", "Sets its own screen size, so once is enough.");

async function eachPage(
  page: Page,
  student: TestUser,
  check: (name: string, title: string) => Promise<void>,
) {
  test.setTimeout(180_000);
  const cookies = await page.context().cookies();
  for (const visit of PAGES) {
    await page.context().clearCookies();
    if (!visit.signedOut) await page.context().addCookies(cookies);
    const response = await page.goto(await pathOf(visit, student));
    expect(response?.status(), visit.name).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }), visit.name).toHaveCount(1);
    await test.step(visit.name, () => check(visit.name, visit.title));
  }
}

test("titles, headings, and landmarks", async ({ page, student }) => {
  await eachPage(page, student, async (name, title) => {
    await expect.soft(page, name).toHaveTitle(title);
    await expect.soft(page.locator("html"), name).toHaveAttribute("lang", "en");
    await expect.soft(page.getByRole("main"), name).toHaveCount(1);
    const levels = await page
      .getByRole("heading")
      .evaluateAll((all) => all.map((h) => ({ level: Number(h.tagName[1]), text: h.textContent })));
    expect.soft(levels[0]?.level, `${name}: first heading`).toBe(1);
    const skipped = levels.filter((h, i) => i > 0 && h.level > levels[i - 1]!.level + 1);
    expect.soft(skipped, `${name}: skipped a heading level`).toEqual([]);
    await expectAccessible(page);
  });
});

/** Presses Tab through the whole page. Lists controls that were never reached, had no focus ring, or were covered. */
async function tabThrough(page: Page): Promise<string[]> {
  const count = await page.evaluate(() => {
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        "a[href], button, input, select, textarea, summary, [tabindex='0']",
      ),
    ].filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.matches(":disabled"));
    for (const el of controls) {
      // Tab stops once in a radio group. Arrow keys do the rest.
      const group = el.matches("input[type=radio]") && (el as HTMLInputElement).name;
      const first = group && controls.find((c) => (c as HTMLInputElement).name === group);
      const chosen = group && controls.find((c) => c.matches(`[name="${group}"]:checked`));
      if (!group || el === (chosen || first)) el.dataset.waiting = "";
    }
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute("tabindex");
    return document.querySelectorAll("[data-waiting]").length;
  });
  const problems: string[] = [];
  // Browsers also stop at wide formulas, so there can be more stops than controls.
  for (let i = 0; i < count + 20; i++) {
    if ((await page.locator("[data-waiting]").count()) === 0) break;
    await page.keyboard.press("Tab");
    const problem = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (el === document.body) return null;
      const name = `${el.tagName.toLowerCase()} "${(el.ariaLabel ?? el.textContent ?? "").trim().slice(0, 40)}"`;
      delete el.dataset.waiting;
      if (el.tabIndex > 0) return `${name} jumps the order`;
      // Answer choices hide the radio button and outline the whole row.
      const shown = el.matches(".sr-only") ? (el.closest("label") ?? el) : el;
      const style = getComputedStyle(shown);
      if (style.outlineStyle === "none" || parseFloat(style.outlineWidth) < 2)
        return `${name} has no focus ring`;
      const box = shown.getBoundingClientRect();
      const [left, right] = [Math.max(box.left, 0), Math.min(box.right, innerWidth)];
      const [top, bottom] = [Math.max(box.top, 0), Math.min(box.bottom, innerHeight)];
      if (right <= left || bottom <= top) return `${name} is off the screen`;
      const uncovered = [0.1, 0.5, 0.9].some((y) =>
        [0.1, 0.5, 0.9].some((x) => {
          const hit = document.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y);
          return shown.contains(hit) || hit?.contains(shown);
        }),
      );
      return uncovered ? null : `${name} is covered`;
    });
    if (problem) problems.push(problem);
  }
  const missed = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-waiting]")].map(
      (el) =>
        `${el.tagName.toLowerCase()} "${(el.ariaLabel ?? el.textContent ?? "").trim().slice(0, 40)}" never got focus`,
    ),
  );
  return [...problems, ...missed];
}

test("Tab reaches every control, and each one shows it has focus", async ({ page, student }) => {
  await eachPage(page, student, async (name) => {
    // The quiz moves focus to its question once it's ready.
    await page.waitForLoadState("networkidle");
    expect.soft(await tabThrough(page), name).toEqual([]);
  });
});

const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.textContent?.trim() || document.activeElement?.ariaLabel);

test("pop-ups open, close, and give focus back with only the keyboard", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto("/c/sample-course/u1/learn/1-1-salt-towns");
  await page.waitForLoadState("networkidle");

  const term = page.locator(".reading button[aria-expanded]").first();
  await term.focus();
  await page.keyboard.press("Enter");
  await expect(term).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(term).toHaveAttribute("aria-expanded", "false");
  await expect(term).toBeFocused();

  const report = page.getByRole("button", { name: "Report a mistake" });
  await report.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Report a mistake" });
  await expect(dialog).toBeVisible();
  // Tab can leave for the browser's own buttons, but never for the page behind.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => document.activeElement === document.body || !!document.activeElement?.closest("dialog"),
      ),
      `Tab ${i + 1} left the dialog for ${await focused(page)}`,
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(report).toBeFocused();

  const menu = page.locator("header summary");
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Settings" })).toBeHidden();
  await expect(menu).toBeFocused();

  // A timeline pop-up has a link inside, so focus can be in the part that goes away.
  await page.goto("/c/sample-course/u1/learn");
  await page.waitForLoadState("networkidle");
  const event = page
    .getByRole("region", { name: /^Timeline/ })
    .getByRole("button")
    .first();
  await event.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("region", { name: /^Timeline/ }).getByRole("link")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(event).toHaveAttribute("aria-expanded", "false");
  await expect(event).toBeFocused();
});

test("flashcards work with only the keyboard", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto("/c/sample-course/u1/practice/flashcards");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Start" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 of 12")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByRole("group", { name: "How well did you know it?" })).toBeVisible();
  expect(await tabThrough(page)).toEqual([]);
  await page.keyboard.press("3");
  await expect(page.getByText("2 of 12")).toBeVisible();
  // Focus lands on the new card, not back at the top of the page.
  expect(await page.evaluate(() => !!document.activeElement?.querySelector(".flip"))).toBe(true);
});

for (const [name, size] of [
  ["a 320px screen", { width: 320, height: 568 }],
  // 200% zoom halves the room a page has: this is a 1280 by 800 laptop.
  ["200% zoom", { width: 640, height: 400 }],
] as const)
  test(`nothing scrolls sideways at ${name}, and focus stays visible`, async ({ page, student }) => {
    desktopOnly();
    await page.setViewportSize(size);
    await eachPage(page, student, async (where) => {
      await page.waitForLoadState("networkidle");
      const wide = await page.evaluate(() => {
        if (document.documentElement.scrollWidth <= innerWidth) return [];
        return [...document.querySelectorAll("body *")]
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
          .map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 80))
          .slice(0, 5);
      });
      expect.soft(wide, where).toEqual([]);
      expect.soft(await tabThrough(page), where).toEqual([]);
    });
  });

/** Anything on the page that is moving, or would. */
const moving = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("*")]
      .filter((el) => {
        const s = getComputedStyle(el);
        return s.animationName !== "none" || s.transitionDuration.split(", ").some((d) => parseFloat(d) > 0);
      })
      .map((el) => `${el.tagName.toLowerCase()}.${el.getAttribute("class")}`.slice(0, 80)),
  );

test("nothing moves when the device or the student asks for less motion", async ({ page, student }) => {
  desktopOnly();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/settings");
  expect((await moving(page)).length, "buttons fade by default, so the check can fail").toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await eachPage(page, student, async (name) => expect.soft(await moving(page), name).toEqual([]));

  // The setting wins over the device, both ways.
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Motion").selectOption("full");
  await expect(page.getByText("Saved.")).toBeVisible();
  expect((await moving(page)).length).toBeGreaterThan(0);
  await page.getByLabel("Motion").selectOption("reduce");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await moving(page)).toEqual([]);
});

test("high-contrast mode keeps progress, choices, and dots visible", async ({ page, student }) => {
  desktopOnly();
  const color = (selector: string, property: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    await page.goto(await startedQuiz(student));
    await page.waitForLoadState("networkidle");
    const background = await color("body", "background-color");
    const bar = "section [role=progressbar]";
    expect(await color(`${bar} > div`, "background-color")).not.toBe(background);
    expect(await color(bar, "background-color"), "an empty bar doesn't look full").toBe(background);
    const submit = (property: string) => color(".btn-primary", property);
    expect(await submit("color"), "a disabled button").not.toBe(await submit("background-color"));
    await page.keyboard.press("2");
    // The button fades in when a choice is picked.
    await expect(async () => expect(await submit("color")).not.toBe(await submit("background-color"))).toPass(
      { timeout: 2000 },
    );
    // Without this the browser paints over the label.
    expect(await submit("forced-color-adjust")).toBe("none");
    const choice = (checked: string) => color(`[role=radiogroup] label:${checked}`, "background-color");
    expect(await choice("has(:checked)")).not.toBe(await choice("not(:has(:checked))"));
    await page.goto("/c/sample-course/u1/learn/1-1-salt-towns");
    expect(await color("[aria-label='Must know']", "background-color")).not.toBe(background);
    const tabs = "nav[aria-label=Unit] a";
    expect(await color(`${tabs}[aria-current]`, "border-bottom-color")).not.toBe(background);
    expect(await color(`${tabs}:not([aria-current])`, "border-bottom-color")).toBe(background);
  }
});

test("search engines may list only the pages anyone can open", async ({ page, student }) => {
  const robots = () => page.locator('meta[name="robots"]').getAttribute("content");
  for (const path of ["/privacy", "/terms", "/about", "/community-guidelines"]) {
    await page.goto(path);
    expect(await robots(), path).toBe("index, follow");
  }
  for (const path of ["/", "/courses", "/settings"]) {
    await page.goto(path);
    expect(await robots(), `${path} for ${student.id}`).toBe("noindex, nofollow");
  }
  await page.context().clearCookies();
  for (const [path, content] of [
    ["/", "index, follow"],
    ["/sign-in", "noindex, nofollow"],
  ]) {
    await page.goto(path!);
    expect(await robots(), path).toBe(content);
  }
});
