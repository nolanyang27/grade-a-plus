// The site on launch day: no courses yet. Run it with `pnpm test:empty`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, expectAccessible, signInAs, test as base } from "../support/e2e";
import { makeUser, removeUser, type TestUser } from "../support/local";

type Problems = string[];
type Make = (profile: Record<string, unknown>) => Promise<TestUser>;
/** `problems` collects anything that went wrong in the browser. `signUp` signs in as a new person. */
const test = base.extend<{ problems: Problems; signUp: Make }>({
  problems: [
    async ({ page }, run) => {
      const problems: Problems = [];
      page.on("pageerror", (e) => problems.push(e.message));
      page.on("console", (m) => {
        // The browser reports a 404 page as an error. Each test checks the status itself.
        if (m.type() === "error" && !m.text().includes("status of 404")) problems.push(m.text());
      });
      page.on("response", (r) => {
        const { pathname } = new URL(r.url());
        if (r.status() >= 400 && !r.request().isNavigationRequest())
          problems.push(`${r.status()} ${pathname}`);
      });
      await run(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
  signUp: async ({ page }, run) => {
    let user: TestUser | undefined;
    await run(async (profile) => {
      user = await makeUser("Newcomer", profile);
      await signInAs(page, user);
      return user;
    });
    if (user) await removeUser(user);
  },
});

const h1 = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });

/** The page on screen reads well in light and dark, fits the screen, and shows nothing from the sample course. */
async function check(page: Page, name: string) {
  await page.waitForLoadState("networkidle");
  await test.step(name, async () => {
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expectAccessible(page);
    }
    const [wide, room] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(wide, "nothing scrolls sideways").toBeLessThanOrEqual(room!);
    if (!name.startsWith("admin"))
      await expect(page.locator("body")).not.toContainText(/sample course|salt|undefined|NaN/i);
    // With no courses, these lead nowhere.
    await expect
      .soft(page.getByText(/^(Start practicing|Pick a course to practice|add a course)$/i))
      .toHaveCount(0);
  });
}

async function open(page: Page, path: string, name: string) {
  expect((await page.goto(path))?.status(), path).toBe(200);
  await check(page, name);
}

test("the build holds nothing from the sample course", () => {
  test.skip(test.info().project.name !== "desktop", "Once is enough.");
  const site = process.env.EMPTY_SITE!;
  const found = [".next/server", ".next/static", "generated", "public"].flatMap((dir) =>
    readdirSync(join(site, dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name))
      .filter((f) => /ZQX-ANSWER-CANARY|salt-towns/.test(readFileSync(f, "latin1"))),
  );
  expect(found).toEqual([]);
});

test("a visitor who isn't signed in", async ({ page }) => {
  await open(page, "/", "landing");
  await page.getByRole("main").getByRole("link", { name: "Sign in or create an account" }).click();
  await expect(h1(page, "Sign in")).toBeVisible();
  await check(page, "sign-in");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(h1(page, "Create an account")).toBeVisible();
  await check(page, "create-account");
  for (const path of ["/privacy", "/terms", "/community-guidelines", "/about"])
    await open(page, path, `visitor${path.replace("/", "-")}`);
  await page.goto("/c/made-up");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fc%2Fmade-up$/);
});

test("a new student, from setup to every page", async ({ page, signUp }) => {
  test.setTimeout(120_000);
  await signUp({ onboarded_at: null });
  await page.goto("/");
  await expect(h1(page, "Pick a nickname")).toBeVisible();
  await check(page, "onboarding-1");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(h1(page, "Your courses")).toBeFocused();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  await expect(page.getByText("No courses yet. They're on the way.")).toBeVisible();
  await check(page, "onboarding-2");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(h1(page, /^Good /)).toBeVisible();
  await expect(page.getByText("Your plan shows up here once there are courses to study.")).toBeVisible();
  await check(page, "home");
  await page.getByRole("link", { name: "See courses" }).click();
  await expect(h1(page, "Courses")).toBeVisible();
  await expect(page.getByText("No courses yet.")).toBeVisible();
  await check(page, "courses");
  await page.getByLabel("Class name").fill("AP Nothing Here");
  await page.getByRole("button", { name: "Ask for this class" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "AP Nothing Here" })).toContainText("Sent");
  await check(page, "courses-asked");
  await open(page, "/settings", "settings");

  await open(page, "/review", "review");
  await open(page, "/review?start=cards", "review-cards");
  await open(page, "/groups", "groups");
  await open(page, "/leaderboard", "leaderboard");
  await open(page, "/leaderboard?period=all", "leaderboard-all");
  // The loading screen has already gone out with a 200 by the time these turn out not to exist.
  for (const path of [
    "/c/made-up",
    "/c/sample-course",
    "/c/made-up/u1/learn",
    "/c/made-up/challenge",
    "/nope",
  ]) {
    await page.goto(path);
    await expect(h1(page, "That page doesn't exist"), path).toBeVisible();
  }
  await check(page, "not-found");
  for (const path of ["/privacy", "/terms", "/community-guidelines", "/about"])
    await open(page, path, path.slice(1));

  await page.getByRole("button", { name: "Search" }).click();
  const search = page.getByRole("combobox", { name: /^Search/ });
  await expect(page.getByRole("option", { name: "Home" })).toBeVisible();
  await check(page, "search");
  await search.fill("photosynthesis");
  await expect(page.getByText("There are no courses to search yet.")).toBeVisible();
  await check(page, "search-none");
});

test("an admin", async ({ page, signUp }) => {
  await signUp({ role: "admin" });
  for (const path of ["", "/requests", "/feedback", "/students", "/announcements", "/content", "/log"])
    await open(page, `/admin${path}`, `admin${path.replace("/", "-")}`);
  await page.goto("/admin/content");
  await expect(page.getByText("No courses in this build yet.")).toBeVisible();
  await page.goto("/admin/questions/made-up.u1.q0001");
  await expect(h1(page, "That page doesn't exist")).toBeVisible();
});
