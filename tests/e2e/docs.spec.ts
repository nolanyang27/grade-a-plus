import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "../support/e2e";

const PAGES = [
  { path: "/privacy", title: "Privacy", draft: true },
  { path: "/terms", title: "Terms", draft: true },
  { path: "/about", title: "About Grade A+", draft: false },
  { path: "/community-guidelines", title: "Community guidelines", draft: false },
];

async function checkPages(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  for (const { path, title, draft } of PAGES) {
    expect((await page.goto(path))?.status(), path).toBe(200);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(page.getByText("This is a draft.")).toHaveCount(draft ? 1 : 0);
    await expectAccessible(page);
    const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(content, path).toBeLessThanOrEqual(screen!);
  }
  expect(problems).toEqual([]);
}

test("signed-out visitors can read every policy page", async ({ page }) => {
  await checkPages(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL("/privacy");
});

test("signed-in students can read every policy page", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await checkPages(page);
});

test("the privacy page links to the controls it describes", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto("/privacy");
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/settings#data");
  for (const name of ["Download my data", "Delete my account"])
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel("Show me on leaderboards and in Community")).toBeVisible();
});
