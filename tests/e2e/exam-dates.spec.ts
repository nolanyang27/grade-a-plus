import { pacificToday, shortDate } from "../../lib/format";
import { admin, expect, expectAccessible, test } from "../support/e2e";
import type { TestUser } from "../support/local";

// The sample course's made-up exam is far off, so these tests don't expire. See content/_fixtures/exam-dates.yaml.
const COURSE = "sample-course";
const EXAM = "2099-05-04";
const day = (offset: number) => pacificToday(new Date(Date.now() + offset * 86_400_000));
const enroll = async (user: TestUser, testDate: string | null) => {
  const { error } = await admin
    .from("enrollments")
    .insert({ user_id: user.id, course_id: COURSE, test_date: testDate });
  if (error) throw error;
};

test("the exam date shows without typing anything in", async ({ page, student }) => {
  await enroll(student, null);
  await page.goto("/");
  const courses = page.getByRole("region", { name: "My courses" });
  await expect(courses).toContainText("AP exam May 4");
  await expect(courses).not.toContainText("No test date");
  // Months away, so the plan is the usual one.
  const today = page.getByRole("region", { name: "Today" });
  await expect(today).toContainText("Learn 1.1");
  await expect(today).not.toContainText("AP exam");
  await expectAccessible(page);

  await page.goto(`/c/${COURSE}`);
  await expect(page.getByText("AP exam: Monday, May 4. Late testing: Tuesday, May 19.")).toBeVisible();
  await expect(page.getByText("next test")).toHaveCount(0);
  await expectAccessible(page);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
});

test("the student's own test date comes first, and the exam stays in view", async ({ page, student }) => {
  await enroll(student, day(5));
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Today" })).toContainText("Test in 5 days.");
  const courses = page.getByRole("region", { name: "My courses" });
  await expect(courses).toContainText(`Test ${shortDate(day(5))}AP exam May 4`);
  await expectAccessible(page);
  await page.goto(`/c/${COURSE}`);
  await expect(page.getByText(`next test ${shortDate(day(5))}`)).toBeVisible();
  await expect(page.getByText("AP exam: Monday, May 4.")).toBeVisible();
});

test("a test date that has passed isn't called the next test", async ({ page, student }) => {
  await enroll(student, day(-3));
  await page.goto(`/c/${COURSE}`);
  await expect(page.getByText("AP exam: Monday, May 4.")).toBeVisible();
  await expect(page.getByText("next test")).toHaveCount(0);
  await page.goto("/");
  const courses = page.getByRole("region", { name: "My courses" });
  await expect(courses).toContainText(`Last test ${shortDate(day(-3))}`);
  await expect(courses.getByRole("link", { name: "Set the next one" })).toBeVisible();
  await expect(courses).toContainText("AP exam May 4");
  await expectAccessible(page);
});

test("a student who typed in the exam date sees it once", async ({ page, student }) => {
  await enroll(student, EXAM);
  await page.goto("/");
  const courses = page.getByRole("region", { name: "My courses" });
  await expect(courses.getByText(/May 4/)).toHaveCount(1);
  await expect(courses).toContainText("AP exam May 4");
  await page.goto(`/c/${COURSE}`);
  await expect(page.getByText(/AP exam: Monday, May 4/)).toBeVisible();
  await expect(page.getByText("next test")).toHaveCount(0);
});
