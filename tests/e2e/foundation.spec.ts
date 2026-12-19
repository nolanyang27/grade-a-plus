import { expect, expectAccessible, test } from "../support/e2e";

const UNIT = "/c/sample-course";

test("signed-out visitors see the landing page and can't open a course", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Study for your Bellarmine classes");
  await expectAccessible(page);
  await page.goto(UNIT);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await expectAccessible(page);
});

test("a student can go from courses to a topic and mark it reviewed", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  for (const path of ["/", "/courses", "/settings", UNIT]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page);
  }
  await page.getByRole("link", { name: /^Unit 1/ }).click();
  await expect(page.getByRole("heading", { name: "The big picture" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: /^Start with/ }).click();
  await expect(page).toHaveURL(/\/learn\/[^/]+$/);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Mark as reviewed" }).click();
  await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toBeVisible();
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  expect(problems).toEqual([]);
});
