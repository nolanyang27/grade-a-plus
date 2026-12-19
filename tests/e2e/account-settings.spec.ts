import type { Page } from "@playwright/test";
import {
  expectRefused,
  expireAccess,
  mailTo,
  readSession,
  signInWithCode,
  tabTo,
  test,
} from "../support/account";
import { admin, expect, expectAccessible, signInAs } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";
import sample from "../support/sample";

const COURSE = "sample-course";
const NOT_SAVED = "That didn't save. Check your connection and try again.";
const PAST_DATE = "Pick a date that hasn't passed.";
const DARK = "rgb(10, 10, 10)";
const WHITE = "rgb(255, 255, 255)";
const nickname = (page: Page) => page.getByRole("textbox", { name: "Nickname" });
/** Not the loading screen, which is a status too. */
const toast = (page: Page) => page.locator("[role=status][aria-live=polite]");
const nextTest = (page: Page) => page.getByLabel(`Next test for ${sample.title}`, { exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Save profile" });
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const profile = async (id: string) => (await admin.from("profiles").select("*").eq("id", id).single()).data!;
const testDate = async (id: string) =>
  (await admin.from("enrollments").select("test_date").eq("user_id", id).maybeSingle()).data?.test_date;
const pacific = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const enroll = (id: string) => admin.from("enrollments").insert({ user_id: id, course_id: COURSE });

test("a nickname saves with the keyboard, shows everywhere, and follows the rules", async ({
  page,
  student,
}) => {
  await page.goto("/settings");
  await (await tabTo(page, "Nickname", "textbox")).press("ControlOrMeta+a");
  await page.keyboard.type("Night Owl");
  await page.keyboard.press("Enter");
  await expect(toast(page)).toHaveText("Saved.");
  await expect(nickname(page)).toHaveValue("Night Owl");
  await expect(page.getByLabel("Account menu for Night Owl")).toBeVisible();
  await page.reload();
  await expect(nickname(page)).toHaveValue("Night Owl");

  for (const [bad, why] of [
    ["   ", "Nicknames are 2 to 24 characters."],
    ["<i>x</i>", "Use letters, numbers, spaces, periods, dashes, or underscores."],
    ["Moderator Sam", "That name is reserved."],
    ["s h i t", "Pick a different nickname."],
  ] as const) {
    await nickname(page).fill(bad);
    await save(page).click();
    await expectRefused(nickname(page), why);
    // What they typed stays, so they can fix it.
    await expect(nickname(page), bad).toHaveValue(bad);
    expect((await profile(student.id)).nickname).toBe("Night Owl");
  }
  await nickname(page).fill("");
  await nickname(page).pressSequentially("A");
  expect(await nickname(page).evaluate((el: HTMLInputElement) => el.validity.tooShort)).toBe(true);
  await nickname(page).fill("");
  await nickname(page).pressSequentially("abcdefghijklmnopqrstuvwxyz");
  await expect(nickname(page)).toHaveValue("abcdefghijklmnopqrstuvwx");
  // Around the browser's own limits, the server still refuses.
  await nickname(page).evaluate((el) => (el.removeAttribute("maxlength"), el.removeAttribute("minlength")));
  for (const bad of ["A", "a".repeat(25)]) {
    await nickname(page).fill(bad);
    await save(page).click();
    await expectRefused(nickname(page), "Nicknames are 2 to 24 characters.");
  }
  await expectAccessible(page);
  await nickname(page).press("Backspace");
  await expect(nickname(page)).toHaveAttribute("aria-invalid", "false");
  expect((await profile(student.id)).nickname).toBe("Night Owl");
});

test("hiding takes a student off the leaderboard and out of Community, and showing puts them back", async ({
  page,
  student,
}) => {
  const viewer = await makeUser("viewer");
  const nick = `Hidden ${student.email.slice(13, 21)}`;
  await admin.from("profiles").update({ nickname: nick }).eq("id", student.id);
  await admin.from("xp_events").insert({ user_id: student.id, amount: 400, reason: "test" });
  const today = pacific(0);
  await admin.from("study_time").insert({
    user_id: student.id,
    unit_id: `${COURSE}.u1`,
    course_id: COURSE,
    day: today,
    seconds: 600,
  });
  const seen = async () => {
    const board = { p_user: viewer.id, p_period: "all", p_scope: "everyone", p_scope_id: null, p_limit: 100 };
    const unit = { p_user: viewer.id, p_unit: `${COURSE}.u1`, p_sort: "time", p_limit: 100 };
    const [a, b] = await Promise.all([
      admin.rpc("get_leaderboard", board),
      admin.rpc("get_unit_studiers", unit),
    ]);
    expect([a.error, b.error]).toEqual([null, null]);
    return [a.data, b.data].map((rows) => (rows as { nickname: string }[]).some((r) => r.nickname === nick));
  };
  try {
    expect(await seen()).toEqual([true, true]);
    await page.goto("/settings");
    const box = page.getByRole("checkbox", { name: /^Show me on leaderboards/ });
    for (const shown of [false, true]) {
      await box.setChecked(shown);
      await save(page).click();
      await expect.poll(seen).toEqual([shown, shown]);
      await page.reload();
      await expect(box).toBeChecked({ checked: shown });
    }
  } finally {
    await removeUser(viewer);
  }
});

test("a theme applies right away and is there before the page draws", async ({
  page,
  student,
  browser,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  expect(await background(page)).toBe(WHITE);
  await tabTo(page, "System", "radio");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  expect(await background(page)).toBe(DARK);
  await expect(toast(page)).toHaveText("Saved.");
  await expect.poll(async () => (await profile(student.id)).theme).toBe("dark");

  // Every theme the page has from its first byte on. One value means it never flashed.
  await page.addInitScript(() => {
    const seen: (string | null)[] = [];
    Object.assign(window, { seen });
    const note = () => {
      const theme = document.documentElement?.getAttribute("data-theme");
      if (document.documentElement && seen.at(-1) !== theme) seen.push(theme);
    };
    new MutationObserver(note).observe(document, { subtree: true, childList: true, attributes: true });
  });
  for (const path of ["/settings", "/courses", "/"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen), path).toEqual(["dark"]);
    expect(await background(page)).toBe(DARK);
    await expectAccessible(page);
  }

  // The page is dark with no scripts at all, so the server sent it that way.
  const plain = await browser.newContext({ baseURL, javaScriptEnabled: false, colorScheme: "light" });
  await plain.addCookies(await page.context().cookies());
  const still = await plain.newPage();
  await still.goto("/about");
  await expect(still.locator("html")).toHaveAttribute("data-theme", "dark");
  await plain.close();

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Light" }).check();
  expect(await background(page)).toBe(WHITE);
  await expect.poll(async () => (await profile(student.id)).theme).toBe("light");
  await page.reload();
  expect(await background(page)).toBe(WHITE);
  await page.getByRole("radio", { name: "System" }).check();
  expect(await background(page)).toBe(DARK);
  await expect.poll(async () => (await profile(student.id)).theme).toBe("system");
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
});

test("motion settings save", async ({ page, student }) => {
  await page.goto("/settings");
  await page.getByLabel("Motion").selectOption("reduce");
  await expect(toast(page)).toHaveText("Saved.");
  expect((await profile(student.id)).reduce_motion).toBe(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await expect(page.getByLabel("Motion")).toHaveValue("reduce");
});

test("a saved theme follows the student to a new device, and doesn't stay for the next one", async ({
  page,
  visitor,
}) => {
  const made = await admin.auth.admin.createUser({ email: visitor.email, email_confirm: true });
  const id = made.data.user!.id;
  const set = { onboarded_at: new Date().toISOString(), theme: "dark", reduce_motion: true };
  await admin.from("profiles").update(set).eq("id", id);
  await page.emulateMedia({ colorScheme: "light" });
  await signInWithCode(page, visitor.email, "/settings");
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

  // Someone else signs in on the same computer, with no theme of their own.
  await page.getByRole("button", { name: "Sign out (this device)" }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await admin.from("profiles").update({ theme: "system", reduce_motion: null }).eq("id", id);
  await page.waitForTimeout(1100);
  expect(await mailTo(visitor.email)).toHaveLength(1);
  await signInWithCode(page, visitor.email, "/settings", 2);
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("radio", { name: "System" })).toBeChecked();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await expect(page.locator("html")).not.toHaveAttribute("data-motion");
});

test("courses can be added and removed, and keep their test date", async ({ page, student }) => {
  await page.goto("/settings");
  await expect(page.getByText("You haven't added any courses.")).toBeVisible();
  await page.getByRole("link", { name: "See courses" }).click();
  await page
    .getByRole("button", { name: /^Add to my courses/ })
    .first()
    .click();
  await expect(toast(page)).toHaveText("Added to your courses.");
  await page.goto("/settings");
  const date = nextTest(page);
  await date.fill(pacific(21));
  await expect(toast(page)).toHaveText("Test date saved.");
  expect(await testDate(student.id)).toBe(pacific(21));
  await page.reload();
  await expect(date).toHaveValue(pacific(21));
  await expectAccessible(page);
  await date.fill("");
  await expect.poll(() => testDate(student.id)).toBeNull();
  await page.getByRole("button", { name: /^Remove / }).click();
  await expect(toast(page)).toHaveText("Removed. Your progress is kept.");
  await expect(page.getByText("You haven't added any courses.")).toBeVisible();
  expect(await testDate(student.id)).toBeUndefined();
});

test("a test date typed one key at a time saves once, without errors along the way", async ({
  page,
  student,
}) => {
  await enroll(student.id);
  await page.goto("/settings");
  // Digits typed while React is still taking over the page are lost. No one types that soon after it opens.
  await page.waitForLoadState("networkidle");
  const said: string[] = [];
  await page.exposeFunction("heard", (text: string) => void said.push(text));
  await toast(page).evaluate((el) => {
    const { heard } = window as unknown as { heard: (text: string) => void };
    new MutationObserver(() => el.textContent && heard(el.textContent)).observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  const [year, month, day] = pacific(40).split("-");
  await nextTest(page).focus();
  await page.keyboard.type(month! + day!);
  for (const digit of year!) {
    await page.keyboard.press(digit);
    await page.waitForTimeout(250);
  }
  await expect.poll(() => testDate(student.id)).toBe(pacific(40));
  await expect.poll(() => said).toEqual(["Test date saved."]);
});

test("a test date that has passed is refused", async ({ page, student }) => {
  await enroll(student.id);
  await page.goto("/settings");
  const date = nextTest(page);
  await date.fill(pacific(-2));
  await tabTo(page, `Remove ${sample.title}`);
  await expect(date).toHaveAccessibleDescription(PAST_DATE);
  await expect(date).toHaveAttribute("aria-invalid", "true");
  // Leaving the field still works. The keyboard is never pulled back into it.
  await expect(date).not.toBeFocused();
  await expectAccessible(page);
  expect(await testDate(student.id)).toBeNull();
  await date.evaluate((el) => el.removeAttribute("min"));
  await date.fill(pacific(-3));
  await expect(date).toHaveAccessibleDescription(PAST_DATE);
  expect(await testDate(student.id)).toBeNull();
  await date.fill(pacific(9));
  await expect(toast(page)).toHaveText("Test date saved.");
  await expect(date).toHaveAttribute("aria-invalid", "false");
});

test("a change that didn't save says so beside it until it's tried again", async ({ page, student }) => {
  test.setTimeout(60_000);
  await enroll(student.id);
  await page.goto("/settings");
  let down = true;
  await page.route("**/settings", (route) =>
    down && route.request().headers()["next-action"] ? route.abort() : route.continue(),
  );
  const themes = page.getByRole("radiogroup", { name: "Theme" });
  const motion = page.getByLabel("Motion");
  const remove = page.getByRole("button", { name: `Remove ${sample.title}` });
  const message = page.getByLabel("Suggest a feature or a course");
  const again = (about: string) =>
    page.getByRole("region", { name: about }).getByRole("button", { name: "Try again" });

  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(themes).toHaveAccessibleDescription(NOT_SAVED);
  await nextTest(page).fill(pacific(12));
  await expect(nextTest(page)).toHaveAccessibleDescription(NOT_SAVED);
  await nickname(page).fill("Offline Owl");
  await save(page).click();
  await expectRefused(nickname(page), NOT_SAVED);
  await message.fill("account test");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expectRefused(message, NOT_SAVED);
  await expect(message).toHaveValue("account test");

  // A toast would be gone by now.
  await page.waitForTimeout(6000);
  for (const field of [themes, nextTest(page), nickname(page), message])
    await expect(field).toHaveAccessibleDescription(NOT_SAVED);
  await expectAccessible(page);

  down = false;
  await again("Appearance").click();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeFocused();
  await expect(themes).toHaveAttribute("aria-invalid", "false");
  await expect.poll(async () => (await profile(student.id)).theme).toBe("dark");
  await again("My courses").click();
  await expect(nextTest(page)).toBeFocused();
  await expect.poll(() => testDate(student.id)).toBe(pacific(12));
  await save(page).click();
  await expect.poll(async () => (await profile(student.id)).nickname).toBe("Offline Owl");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(message).toHaveValue("");
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);

  down = true;
  await motion.selectOption("reduce");
  await expect(motion).toHaveAccessibleDescription(NOT_SAVED);
  await remove.click();
  await expect(remove).toHaveAccessibleDescription(NOT_SAVED);
  down = false;
  await remove.click();
  await expect(page.getByText("You haven't added any courses.")).toBeVisible();
  await again("Appearance").click();
  await expect.poll(async () => (await profile(student.id)).reduce_motion).toBe(true);
});

test("signing out ends this device's session only", async ({ page, student, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL });
  try {
    const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email: student.email });
    const { anon } = await import("../support/local");
    const client = anon();
    await client.auth.verifyOtp({ token_hash: data.properties!.hashed_token, type: "magiclink" });
    const tab = await other.newPage();
    await signInAs(tab, { ...student, client });

    await page.goto("/settings");
    const { refresh_token } = (await readSession(page.context()))!;
    await page.getByLabel(/^Account menu/).focus();
    await page.keyboard.press("Enter");
    await tabTo(page, "Sign out", "button", page.getByRole("banner"));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    expect(await readSession(page.context())).toBeNull();
    expect((await anon().auth.refreshSession({ refresh_token })).error).not.toBeNull();

    // The next person at this computer can't go back to what was on screen.
    await page.goBack();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
    await expect(nickname(page)).toHaveCount(0);

    await expireAccess(other);
    await tab.goto("/settings");
    await expect(tab.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  } finally {
    await other.close();
  }
});

for (const [name, place] of [
  ["Sign out (this device)", "main"],
  ["Sign out everywhere", "main"],
  ["Sign out", "banner"],
] as const)
  test(`"${name}" in the ${place} still works after the session has ended`, async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/settings");
    const { error } = await admin.auth.admin.signOut(
      (await readSession(page.context()))!.access_token,
      "global",
    );
    expect(error).toBeNull();
    await expireAccess(page.context());
    if (place === "banner") await page.getByLabel(/^Account menu/).click();
    await page.getByRole(place).getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    expect(await readSession(page.context())).toBeNull();
  });

test("signing out everywhere ends the other devices' sessions too", async ({
  page,
  student,
  browser,
  baseURL,
}) => {
  const other = await browser.newContext({ baseURL });
  try {
    const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email: student.email });
    const { anon } = await import("../support/local");
    const client = anon();
    await client.auth.verifyOtp({ token_hash: data.properties!.hashed_token, type: "magiclink" });
    const tab = await other.newPage();
    await signInAs(tab, { ...student, client });
    await tab.goto("/settings");
    await expect(nickname(tab)).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("region", { name: "Sign out" })).toContainText(
      "Signing out everywhere can take up to an hour to reach your other devices.",
    );
    await tabTo(page, "Sign out everywhere");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    expect(await readSession(page.context())).toBeNull();

    // The other device can't renew its session, so it ends when its access token does (an hour at most).
    await expireAccess(other);
    await tab.goto("/settings");
    await expect(tab).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
  } finally {
    await other.close();
  }
});
