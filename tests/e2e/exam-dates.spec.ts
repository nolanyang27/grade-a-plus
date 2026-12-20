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

test("pick a test date, get a plan, and Today says the same", async ({ page, student }) => {
  await enroll(student, null);
  await page.goto(`/c/${COURSE}`);
  const plan = page.getByRole("region", { name: "Cram plan" });
  await expect(plan).toContainText("Pick your test date to get a plan for each day.");
  await expect(plan.locator("ol")).toHaveCount(0);
  await plan.locator("input").fill(day(5));
  await expect(page.getByText("Test date saved.")).toBeVisible();
  await expect(plan.locator("ol > li")).toHaveCount(5);

  const set = async (date: string) => {
    const { error } = await admin.from("enrollments").update({ test_date: date }).eq("user_id", student.id);
    if (error) throw error;
  };
  await set(day(15));
  await page.goto(`/c/${COURSE}`);
  await expect(page.getByText("next test")).toBeVisible();
  await expect(plan).toContainText("Your plan shows up two weeks before.");

  // Four new topics need two quizzes each, so two a day for four days, then the unit test.
  await set(day(5));
  await page.goto("/");
  await page.getByRole("link", { name: /^Practice 2 topics Test in 5 days\./ }).click();
  await expect(page).toHaveURL(`/c/${COURSE}#plan`);
  const days = plan.locator("ol > li");
  await expect(days).toHaveCount(5);
  await expect(plan.locator("[aria-current=date]")).toHaveText(/^Today1\.1 The salt towns.*1\.2/);
  await expect(days.last()).toContainText("Unit test");
  await expectAccessible(page);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  await days.first().getByRole("link").first().click();
  await expect(page).toHaveURL(`/c/${COURSE}/u1/practice?topic=1-1-salt-towns`);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();

  await set(day(1));
  await page.goto(`/c/${COURSE}`);
  await expect(days).toHaveText(["TodayUnit test"]);
  await page.goto("/");
  await page.getByRole("link", { name: /^Take the Unit 1 test Test tomorrow\./ }).click();
  await expect(page.getByRole("heading", { name: "Unit 1 test" })).toBeVisible();
});

test("a test date can be cleared, and a picker that fills in today doesn't save it", async ({
  page,
  student,
}) => {
  await enroll(student, null);
  await page.goto(`/c/${COURSE}`);
  const plan = page.getByRole("region", { name: "Cram plan" });
  const field = plan.locator("input");
  const clear = plan.getByRole("button", { name: "Clear" });
  const saved = async () =>
    (await admin.from("enrollments").select("test_date").eq("user_id", student.id).single()).data!.test_date;
  await expect(clear).toHaveCount(0);

  // What an iPhone does when the picker opens. Then they choose the real day.
  await field.focus();
  await field.fill(day(0));
  await page.waitForTimeout(500);
  expect(await saved()).toBeNull();
  await field.fill(day(5));
  await expect(page.getByText("Test date saved.")).toBeVisible();
  await expect(plan.locator("ol > li")).toHaveCount(5);
  expect(await saved()).toBe(day(5));

  await clear.click();
  await expect(page.getByText("Test date cleared.")).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(field).not.toBeFocused();
  await expect(clear).toHaveCount(0);
  await expect(plan).toContainText("Pick your test date to get a plan for each day.");
  expect(await saved()).toBeNull();
  await expectAccessible(page);
});
