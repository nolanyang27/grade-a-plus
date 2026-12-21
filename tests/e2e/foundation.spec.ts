import { expect, expectAccessible, test } from "../support/e2e";

const UNIT = "/c/sample-course";

test("signed-out visitors see the landing page and can't open a course", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Study for your Bellarmine classes");
  await expectAccessible(page);
  // The examples move on their own, and picking one holds it.
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true", { timeout: 8000 });
  await tabs.nth(2).click();
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel").getByRole("img", { name: /APUSH topic 6.2/ })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(4500);
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("table", { name: "Leaderboard, this week" }).getByRole("row")).toHaveCount(6);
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
  await page.getByRole("link", { name: /^Start \d/ }).click();
  await expect(page).toHaveURL(/\/learn\/[^/]+$/);
  await expectAccessible(page);
  const saved = page.waitForResponse(
    (r) => r.request().method() === "POST" && !!r.request().headers()["next-action"],
  );
  await page.getByRole("button", { name: "Mark as reviewed" }).click();
  await (await saved).finished();
  await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toBeVisible();
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  expect(problems).toEqual([]);
});

test("every page renders for a student, and admin doesn't exist for them", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  const paths = [
    "/review",
    "/leaderboard",
    "/groups",
    "/privacy",
    "/terms",
    "/about",
    "/community-guidelines",
    "/c/sample-course/challenge",
  ];
  for (const path of paths) {
    expect((await page.goto(path))?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  for (const path of ["/admin", "/c/not-a-course", "/nope"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "That page doesn't exist" }), path).toBeVisible();
  }
});
