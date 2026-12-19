import type { Page } from "@playwright/test";
import { tabTo, test } from "../support/account";
import { admin, expect, expectAccessible, signInAs } from "../support/e2e";
import { makeUser, removeUser, type TestUser } from "../support/local";

const COURSE = "sample-course";
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const profile = async (id: string) =>
  (await admin.from("profiles").select("nickname, visible, onboarded_at").eq("id", id).single()).data!;
const courses = async (id: string) =>
  (await admin.from("enrollments").select("course_id, test_date").eq("user_id", id)).data!;
const pacific = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

const newcomerTest = test.extend<{ newcomer: TestUser }>({
  newcomer: async ({ page }, run) => {
    const user = await makeUser("Newcomer", { onboarded_at: null });
    await signInAs(page, user);
    await run(user);
    await removeUser(user);
  },
});

newcomerTest("every step with only the keyboard, including going back", async ({ page, newcomer }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(heading(page, "Pick a nickname")).toBeVisible();
  await expect(page.getByText("This is the only name other students see.")).toBeVisible();
  await expect(page.getByLabel("Nickname")).toHaveValue("Newcomer T.");
  await expect(page.getByRole("checkbox")).toBeChecked();
  await expectAccessible(page);

  await (await tabTo(page, /^Nickname/, "textbox")).press("ControlOrMeta+a");
  await page.keyboard.type("Night Owl");
  await tabTo(page, /^Show me on leaderboards/, "checkbox");
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await tabTo(page, "Next");
  await page.keyboard.press("Enter");

  await expect(heading(page, "Your courses")).toBeFocused();
  await expect(button(page, "Skip for now")).toBeVisible();
  await expectAccessible(page);
  const course = page.getByRole("group").getByRole("checkbox").first();
  await page.keyboard.press("Tab");
  await expect(course).toBeFocused();
  await page.keyboard.press("Space");
  await tabTo(page, "Next");
  await page.keyboard.press("Enter");

  await expect(heading(page, "Next test dates")).toBeFocused();
  await expectAccessible(page);
  await page.locator('input[type="date"]').fill(pacific(30));
  await tabTo(page, "Back");
  await page.keyboard.press("Enter");
  await expect(heading(page, "Your courses")).toBeFocused();
  await expect(course).toBeChecked();
  await tabTo(page, "Back");
  await page.keyboard.press("Enter");
  await expect(heading(page, "Pick a nickname")).toBeFocused();
  await expect(page.getByLabel("Nickname")).toHaveValue("Night Owl");
  await expect(page.getByRole("checkbox")).not.toBeChecked();

  expect((await profile(newcomer.id)).onboarded_at).toBeNull();
  await button(page, "Next").click();
  await button(page, "Next").click();
  await expect(page.locator('input[type="date"]')).toHaveValue(pacific(30));
  await tabTo(page, "Start studying");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await profile(newcomer.id)).toMatchObject({ nickname: "Night Owl", visible: false });
  expect((await profile(newcomer.id)).onboarded_at).not.toBeNull();
  expect(await courses(newcomer.id)).toEqual([{ course_id: COURSE, test_date: pacific(30) }]);

  // Setup happens once.
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/:\d+\/$/);
});

newcomerTest("courses and dates can be skipped", async ({ page, newcomer }) => {
  await page.goto("/onboarding");
  await button(page, "Next").click();
  await button(page, "Skip for now").click();
  await expect(page).toHaveURL(/:\d+\/$/);
  expect((await profile(newcomer.id)).onboarded_at).not.toBeNull();
  expect(await courses(newcomer.id)).toEqual([]);
});

newcomerTest("refreshing halfway starts setup again and saves nothing early", async ({ page, newcomer }) => {
  await page.goto("/onboarding");
  await page.getByLabel("Nickname").fill("Half Way");
  await button(page, "Next").click();
  await page.getByRole("group").getByRole("checkbox").first().check();
  await button(page, "Next").click();
  await expect(heading(page, "Next test dates")).toBeVisible();
  await page.reload();
  await expect(heading(page, "Pick a nickname")).toBeVisible();
  expect(await profile(newcomer.id)).toMatchObject({ nickname: "Newcomer T.", onboarded_at: null });
  expect(await courses(newcomer.id)).toEqual([]);
  await button(page, "Next").click();
  await button(page, "Skip for now").click();
  await expect(page).toHaveURL(/:\d+\/$/);
});

newcomerTest("nicknames follow the rules, and a refused one can be fixed", async ({ page, newcomer }) => {
  await page.goto("/onboarding");
  const name = page.getByLabel("Nickname");
  for (const tooShort of ["", "A"]) {
    await name.fill("");
    await name.pressSequentially(tooShort);
    await button(page, "Next").click();
    await expect(heading(page, "Pick a nickname")).toBeVisible();
    expect(await name.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
  }
  await name.fill("");
  await name.pressSequentially("abcdefghijklmnopqrstuvwxyz");
  await expect(name).toHaveValue("abcdefghijklmnopqrstuvwx");

  for (const [bad, why] of [
    ["   ", "Nicknames are 2 to 24 characters."],
    ["<b>Sam</b>", "Use letters, numbers, spaces, periods, dashes, or underscores."],
    ["sam@bcp.org", "Use letters, numbers, spaces, periods, dashes, or underscores."],
    ["Grade A Team", "That name is reserved."],
    ["s h i t", "Pick a different nickname."],
  ] as const) {
    await name.fill(bad);
    await button(page, "Next").click();
    await expect(page.getByRole("main").getByRole("alert"), bad).toHaveText(why);
    await expect(heading(page, "Pick a nickname")).toBeVisible();
    await expect(name).toHaveValue(bad);
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAccessibleDescription(new RegExp(why));
    await expect(name).toBeFocused();
    expect((await profile(newcomer.id)).onboarded_at).toBeNull();
  }
  await expectAccessible(page);
  await name.fill("Sam_2.0-ok");
  await button(page, "Next").click();
  await expect(heading(page, "Your courses")).toBeFocused();

  // The server checks again at the end, whatever the page sends.
  await page.route("**/onboarding", (route) => {
    const sent = route.request().postData()?.replace("Sam_2.0-ok", "Grade A Team");
    return route.continue(sent ? { postData: sent } : {});
  });
  await button(page, "Skip for now").click();
  await expect(heading(page, "Pick a nickname")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("That name is reserved.");
  await expect(name).toBeFocused();
  expect((await profile(newcomer.id)).onboarded_at).toBeNull();
  await page.unroute("**/onboarding");
  await button(page, "Next").click();
  await button(page, "Skip for now").click();
  await expect(page).toHaveURL(/:\d+\/$/);
  expect((await profile(newcomer.id)).nickname).toBe("Sam_2.0-ok");
});

newcomerTest("a test date that has passed is refused", async ({ page, newcomer }) => {
  await page.goto("/onboarding");
  await button(page, "Next").click();
  await page.getByRole("group").getByRole("checkbox").first().check();
  await button(page, "Next").click();
  const date = page.locator('input[type="date"]');
  await date.fill(pacific(-2));
  await button(page, "Start studying").click();
  expect(await date.evaluate((el: HTMLInputElement) => el.validity.rangeUnderflow)).toBe(true);
  expect((await profile(newcomer.id)).onboarded_at).toBeNull();
  // Around the browser's own check, the server still refuses.
  await date.evaluate((el) => el.removeAttribute("min"));
  await button(page, "Start studying").click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Pick a date that hasn't passed.");
  expect((await profile(newcomer.id)).onboarded_at).toBeNull();
  expect(await courses(newcomer.id)).toEqual([]);
});

newcomerTest("typing another address doesn't skip setup", async ({ page, newcomer, baseURL }) => {
  test.setTimeout(60_000);
  for (const path of [
    "/",
    "/courses",
    "/settings",
    "/review",
    "/leaderboard",
    "/groups",
    "/c/sample-course",
    "/c/sample-course/challenge",
    "/c/sample-course/u1",
    "/c/sample-course/u1/learn",
    "/c/sample-course/u1/practice",
    "/c/sample-course/u1/practice/flashcards",
    "/c/sample-course/u1/play",
    "/c/sample-course/u1/community",
    "/sign-in?next=/courses",
  ]) {
    await page.goto(path);
    const asked = path.replace("/sign-in?next=", "");
    const next = asked === "/" ? "" : `?next=${encodeURIComponent(asked)}`;
    await expect(page, path).toHaveURL(`${baseURL}/onboarding${next}`);
    await expect(heading(page, "Pick a nickname"), path).toBeVisible();
  }
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "That page doesn't exist" })).toBeVisible();
  expect((await profile(newcomer.id)).onboarded_at).toBeNull();
});

test("saving needs setup to be finished, even from a page that's already open", async ({ page, student }) => {
  await page.goto("/settings");
  await admin.from("profiles").update({ onboarded_at: null }).eq("id", student.id);
  await page.getByRole("textbox", { name: "Nickname" }).fill("Skipped It");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("You're signed out. Refresh the page and sign in again.")).toBeVisible();
  expect((await profile(student.id)).nickname).not.toBe("Skipped It");
});

newcomerTest("setup ends on the page they first asked for", async ({ page, newcomer, baseURL }) => {
  expect(newcomer.id).toBeTruthy();
  await page.goto("/c/sample-course?from=link");
  await page.waitForLoadState("networkidle");
  await button(page, "Next").click();
  await button(page, "Skip for now").click();
  await expect(page).toHaveURL(`${baseURL}/c/sample-course?from=link`);
});

newcomerTest(
  "pressing Next before the page is ready keeps the page they asked for",
  async ({ page, newcomer, browser, baseURL }) => {
    expect(newcomer.id).toBeTruthy();
    const slow = await browser.newContext({ baseURL, javaScriptEnabled: false });
    try {
      await slow.addCookies(await page.context().cookies());
      const early = await slow.newPage();
      await early.goto("/c/sample-course?from=link");
      await button(early, "Next").click();
      await expect(early).toHaveURL(`${baseURL}/onboarding?next=%2Fc%2Fsample-course%3Ffrom%3Dlink`);
      await expect(heading(early, "Pick a nickname")).toBeVisible();
    } finally {
      await slow.close();
    }
  },
);

for (const next of ["//evil.example", "https://evil.example", "/\\evil.example", "/onboarding"])
  newcomerTest(`setup never sends a student to ${next}`, async ({ page, newcomer, baseURL }) => {
    expect(newcomer.id).toBeTruthy();
    await page.goto(`/onboarding?next=${encodeURIComponent(next)}`);
    await button(page, "Next").click();
    await button(page, "Skip for now").click();
    await expect(page).toHaveURL(`${baseURL}/`);
  });

newcomerTest("losing the session or the connection during setup is explained", async ({ page, newcomer }) => {
  await page.goto("/onboarding");
  await button(page, "Next").click();
  await page.context().setOffline(true);
  await button(page, "Skip for now").click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "That didn't save. Check your connection and try again.",
  );
  await expect(button(page, "Skip for now")).toBeFocused();
  await page.context().setOffline(false);
  await page.context().clearCookies();
  await button(page, "Skip for now").click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "You're signed out. Refresh the page and sign in again.",
  );
  expect((await profile(newcomer.id)).onboarded_at).toBeNull();
});
