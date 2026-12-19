import type { Page } from "@playwright/test";
import {
  counted,
  fillSignIn,
  findUser,
  JOIN_CODE,
  makeAccount,
  PASSWORD,
  passwordField,
  setCount,
  signUp,
  tabTo,
  test,
} from "../support/account";
import { expect, expectAccessible } from "../support/e2e";
import { CODE_SITE } from "../support/second-site";

// Sign-up is open on the live site. These run on a second copy with SIGN_UP=code, so the switch keeps working.
test.use({ baseURL: CODE_SITE });

const email = (page: Page) => page.getByLabel("School email");
const joinCode = (page: Page) => page.getByLabel("Join code");
const alert = (page: Page) => page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ });
const create = (page: Page) => page.getByRole("button", { name: "Create account" });

test("a new student makes an account with a join code and only the keyboard", async ({ page, visitor }) => {
  await page.goto("/sign-in?next=%2Fc%2Fsample-course");
  await (await tabTo(page, "Create an account", "link")).press("Enter");
  await expect(email(page)).toBeFocused();
  await page.keyboard.type(visitor.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Night Owl");
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(joinCode(page)).toBeFocused();
  await expect(joinCode(page)).toHaveAttribute("autocomplete", "off");
  await expect(joinCode(page)).toHaveAccessibleDescription("The Grade A+ team gives this out at school.");
  await expectAccessible(page);
  await page.keyboard.type(JOIN_CODE);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/:\d+\/c\/sample-course$/);
});

test("the wrong join code makes no account, and the right one can be typed loosely", async ({
  page,
  visitor,
}) => {
  for (const code of ["not-the-code", `${JOIN_CODE}x`, JOIN_CODE.slice(0, -1), "   "]) {
    await signUp(page, visitor.email, { code });
    await expect(alert(page), code).toHaveText("That join code isn't right.");
    await expect(joinCode(page)).toBeFocused();
    await expect(joinCode(page)).toHaveAttribute("aria-invalid", "true");
    await expect(joinCode(page)).toHaveAccessibleDescription(/That join code isn't right\./);
    expect(await findUser(visitor.email)).toBeUndefined();
  }
  await expectAccessible(page);
  // Everything they typed is still there, so only the code needs fixing.
  await expect(email(page)).toHaveValue(visitor.email);
  await expect(passwordField(page)).toHaveValue(PASSWORD);
  expect(await page.content()).not.toContain(JOIN_CODE);
  await joinCode(page).fill(`  ${JOIN_CODE.toUpperCase()} `);
  await create(page).click();
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("the server asks for the join code even when the form doesn't", async ({ page, visitor }) => {
  await page.goto("/sign-in?view=create");
  await joinCode(page).evaluate((field) => field.remove());
  await email(page).fill(visitor.email);
  await page.getByLabel("Username").fill("Night Owl");
  await passwordField(page).fill(PASSWORD);
  await create(page).click();
  await expect(page.locator("#code-error")).toHaveText("That join code isn't right.");
  expect(await findUser(visitor.email)).toBeUndefined();
});

test("one network runs out of join-code guesses, and existing students still get in", async ({
  page,
  visitor,
}) => {
  await setCount("joinIp", visitor.ip, 100, 10 * 60);
  await signUp(page, visitor.email);
  await expect(alert(page)).toHaveText("Too many tries. Wait 10 minutes and try again.");
  expect(await findUser(visitor.email)).toBeUndefined();
  expect(await counted("createIp", visitor.ip)).toBe(0);
  await makeAccount(visitor.email);
  await page.goto("/sign-in");
  await fillSignIn(page, visitor.email);
  await expect(page).toHaveURL(`${CODE_SITE}/`);
});
