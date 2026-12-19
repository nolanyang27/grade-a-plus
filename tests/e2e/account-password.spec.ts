import type { Page } from "@playwright/test";
import {
  fillSignIn,
  findUser,
  makeAccount,
  PASSWORD,
  passwordField,
  readSession,
  signIn,
  signUp,
  tabTo,
  test,
} from "../support/account";
import { admin, expect, expectAccessible, signInAs } from "../support/e2e";
import { anon, makeUser, removeUser } from "../support/local";

const NEW = "waffle-cactus-trombone-9";
const alert = (page: Page) => page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ });
const toast = (page: Page) => page.locator("[role=status][aria-live=polite]");
const change = (page: Page) => page.getByRole("button", { name: "Change password" });
const works = async (email: string, password: string) =>
  !(await anon().auth.signInWithPassword({ email, password })).error;

test("a student changes their password with the keyboard, and every other device is signed out at once", async ({
  page,
  visitor,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await makeAccount(visitor.email);
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-real-ip": visitor.ip } });
  const other = await context.newPage();
  await signIn(other, visitor.email, "/settings");
  await expect(other).toHaveURL(/\/settings$/);
  await page.waitForTimeout(1100); // Sessions are told apart by the second they began.
  await signIn(page, visitor.email, "/settings");
  await expect(page).toHaveURL(/\/settings$/);

  await expect(passwordField(page, "Current password")).toHaveAttribute("autocomplete", "current-password");
  await expect(passwordField(page, "New password")).toHaveAttribute("autocomplete", "new-password");
  await passwordField(page, "Current password").focus();
  await page.keyboard.type("not-their-password-9");
  await tabTo(page, "Show new password");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type(NEW);
  await page.keyboard.press("Enter");
  await expect(alert(page)).toHaveText("That isn't your current password.");
  await expect(passwordField(page, "Current password")).toBeFocused();
  await expect(passwordField(page, "New password")).toHaveValue(NEW);
  await expectAccessible(page);
  expect(await works(visitor.email, PASSWORD)).toBe(true);

  await passwordField(page, "Current password").fill(PASSWORD);
  await passwordField(page, "New password").fill(PASSWORD);
  await change(page).click();
  await expect(alert(page)).toHaveText("Pick a password you haven't used here.");
  await passwordField(page, "New password").fill("bellarmine2027");
  await change(page).click();
  await expect(alert(page)).toHaveText(/too easy to guess/);

  await passwordField(page, "New password").fill(NEW);
  await page.keyboard.press("Enter");
  await expect(toast(page)).toHaveText("Password changed. Your other devices are signed out.");
  await expect(passwordField(page, "Current password")).toHaveValue("");
  await expect(passwordField(page, "New password")).toHaveValue("");
  expect(await works(visitor.email, PASSWORD)).toBe(false);
  expect(await works(visitor.email, NEW)).toBe(true);

  // This device stays signed in. The other one's token hasn't run out, but it stops working anyway.
  await page.goto("/courses");
  await expect(page).toHaveURL(/\/courses$/);
  expect((await other.request.get("/api/export")).status()).toBe(401);
  await other.goto("/settings");
  await expect(other).toHaveURL(/\/sign-in$/);
  await context.close();
});

test("someone at an unlocked computer can't keep guessing the current password", async ({
  page,
  visitor,
}) => {
  await makeAccount(visitor.email);
  await signIn(page, visitor.email, "/settings");
  await passwordField(page, "New password").fill(NEW);
  for (let i = 0; i < 5; i++) {
    const answered = page.waitForResponse((r) => r.request().method() === "POST");
    await passwordField(page, "Current password").fill(`guess-number-${i}`);
    await change(page).click();
    await (await answered).finished();
    await expect(alert(page)).toHaveText("That isn't your current password.");
  }
  await passwordField(page, "Current password").fill(PASSWORD);
  await change(page).click();
  await expect(alert(page)).toHaveText("Too many tries. Wait 10 minutes and try again.");
  expect(await works(visitor.email, NEW)).toBe(false);
});

test("an admin frees an email that someone else signed up with", async ({
  page,
  visitor,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const boss = await makeUser("boss", { role: "admin" });
  const devices = await Promise.all([1, 2].map(() => browser.newContext({ baseURL })));
  for (const device of devices) await device.setExtraHTTPHeaders({ "x-real-ip": visitor.ip });
  const [taker, owner] = await Promise.all(devices.map((d) => d.newPage()));
  try {
    // Someone who isn't the student signs up with their email.
    await signUp(taker!, visitor.email);
    await taker!.getByLabel("Nickname").fill("Not Them");
    await taker!.getByRole("button", { name: "Next" }).click();
    await taker!.getByRole("button", { name: "Skip for now" }).click();
    await expect(taker!).toHaveURL(/:\d+\/$/);
    const { id } = (await findUser(visitor.email))!;

    await signInAs(page, boss);
    await page.goto("/admin/students");
    const search = page.getByRole("searchbox", { name: "Nickname or school email" });
    // Part of an email finds nothing, so nobody can page through them.
    await search.fill(visitor.email.slice(4));
    await search.press("Enter");
    await expect(page.getByText(/^No account uses/)).toBeVisible();
    await search.fill(visitor.email.toUpperCase());
    await search.press("Enter");
    const card = page.getByRole("article", { name: "Not Them" });
    await (await tabTo(page, "Set a temporary password")).press("Enter");
    await expect(card).toBeVisible();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("check in person that this account's school email is theirs");
    await expectAccessible(page);
    await dialog.getByRole("button", { name: "Set a temporary password" }).click();
    const shown = dialog.getByText(/^\w{4}-\w{4}-\w{4}$/);
    await expect(shown).toBeFocused();
    const temporary = await shown.innerText();
    await expectAccessible(page);
    await dialog.getByRole("button", { name: "Done" }).click();
    await card.getByRole("button", { name: "Set a temporary password" }).click();
    await expect(dialog).not.toContainText(temporary);
    await page.keyboard.press("Escape");
    expect(await page.content()).not.toContain(temporary);

    // The taker is out right away, though their token hasn't run out, and their password is no good.
    expect((await taker!.request.get("/api/export")).status()).toBe(401);
    await taker!.goto("/settings");
    await expect(taker!).toHaveURL(/\/sign-in$/);
    expect(await works(visitor.email, PASSWORD)).toBe(false);

    // So keeping the password is a suspension. They can't sign up again with that email either.
    await signUp(taker!, visitor.email);
    await expect(alert(taker!)).toHaveText(/^That email already has an account\./);

    // The log says who did it to whom, and never the password.
    const log = await admin.from("moderation_log").select("*").eq("admin_id", boss.id);
    expect(log.data).toHaveLength(1);
    expect(log.data![0]).toMatchObject({ action: "reset_password", target: `user:${id}`, note: null });
    await page.goto("/admin/log");
    await expect(page.getByText("Set a temporary password").first()).toBeVisible();
    expect(await page.content()).not.toContain(temporary);

    // The real student signs in with it, and can't do anything until they pick their own.
    await signIn(owner!, visitor.email, "/settings", temporary);
    await expect(owner!).toHaveURL(/\/new-password\?next=%2Fsettings$/);
    await expectAccessible(owner!);
    for (const path of ["/", "/courses", "/c/sample-course", "/onboarding", "/sign-in"]) {
      await owner!.goto(path);
      await expect(owner!, path).toHaveURL(/\/new-password/);
    }
    for (const path of ["/api/export", "/api/search/sample-course"])
      expect((await owner!.request.get(path)).status(), path).toBe(401);

    await owner!.goto("/new-password?next=/settings");
    await passwordField(owner!, "Temporary password").fill(temporary);
    await passwordField(owner!, "New password").fill(temporary);
    await change(owner!).click();
    await expect(alert(owner!)).toHaveText("Pick a password you haven't used here.");
    await passwordField(owner!, "New password").fill(NEW);
    await change(owner!).click();
    await expect(owner!).toHaveURL(/:\d+\/settings$/);
    expect(await works(visitor.email, temporary)).toBe(false);

    // The taker still can't get back in, and the student can start over with a clean account.
    await taker!.goto("/settings");
    await expect(taker!).toHaveURL(/\/sign-in$/);
    expect((await taker!.request.get("/api/export")).status()).toBe(401);
    await owner!.getByRole("button", { name: "Delete my account" }).click();
    await owner!.getByLabel("Type DELETE to confirm").fill("DELETE");
    await owner!.keyboard.press("Enter");
    await expect(owner!).toHaveURL(/:\d+\/$/);
    await signUp(owner!, visitor.email);
    await expect(owner!).toHaveURL(/\/onboarding$/);
    expect((await findUser(visitor.email))!.id).not.toBe(id);
  } finally {
    for (const device of devices) await device.close();
    await removeUser(boss);
  }
});

test("an admin can't reset another admin's password, or their own", async ({ page, visitor }) => {
  const boss = await makeUser("boss", { role: "admin" });
  try {
    const id = await makeAccount(visitor.email, { nickname: "Second Admin" });
    await signInAs(page, boss);
    await page.goto("/admin/students");
    await page.getByRole("searchbox").fill(visitor.email);
    await page.getByRole("searchbox").press("Enter");
    await page.getByRole("button", { name: "Set a temporary password" }).click();
    // They become an admin while this dialog is open, so the button is there but the database has to refuse.
    await admin.from("profiles").update({ role: "admin" }).eq("id", id);
    await page.getByRole("dialog").getByRole("button", { name: "Set a temporary password" }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(/That didn't save/);
    expect(await works(visitor.email, PASSWORD)).toBe(true);
    const log = await admin.from("moderation_log").select("id").eq("admin_id", boss.id);
    expect(log.data).toEqual([]);

    for (const email of [visitor.email, boss.email]) {
      await page.keyboard.press("Escape");
      await page.getByRole("searchbox").fill(email);
      await page.getByRole("searchbox").press("Enter");
      await expect(page.getByRole("article").getByText("Admin", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Set a temporary password" })).toHaveCount(0);
    }
  } finally {
    await removeUser(boss);
  }
});

test("a signed-out visitor, or one with their own password, has no use for the new-password page", async ({
  page,
  visitor,
}) => {
  await page.goto("/new-password");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fnew-password$/);
  expect(await readSession(page.context())).toBeNull();
  await makeAccount(visitor.email);
  await fillSignIn(page, visitor.email);
  await expect(page).toHaveURL(/:\d+\/$/);
});
