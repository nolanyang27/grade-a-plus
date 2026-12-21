import type { Page } from "@playwright/test";
import {
  counted,
  fillSignIn,
  findUser,
  forget,
  makeAccount,
  PASSWORD,
  passwordField,
  readSession,
  setCount,
  signIn,
  signUp,
  tabTo,
  test,
} from "../support/account";
import { admin, expect, expectAccessible } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";
import { withSettings } from "../support/second-site";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const ONLY_BCP = "You need an @bcp.org email. Try again with your school one.";
const WRONG = "That email or password isn't right.";
const TOO_MANY = "Too many tries. Wait 10 minutes and try again.";
const EIGHT = "x7$kQ2mV";
const CLOSED = "Sign-up isn't open yet.";
const email = (page: Page) => page.getByLabel("School email");
/** The one message that's showing. The empty places where others would show don't count. */
const alert = (page: Page) => page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ });
const username = (page: Page) => page.getByLabel("Username");
const create = (page: Page) => page.getByRole("button", { name: "Create account" });

test("every way in on the landing page goes to sign-in, and sign-in leads to creating an account", async ({
  page,
}) => {
  await page.goto("/");
  const main = page.getByRole("main");
  // Courses on the landing page aren't links: a visitor can't open one yet.
  await expect(main.getByRole("link")).toHaveCount(2);
  await expect(main.getByRole("link", { name: "Create your account" })).toHaveAttribute(
    "href",
    "/sign-in?view=create",
  );
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute(
    "href",
    "/sign-in",
  );
  await main.getByRole("link", { name: "Sign in or create an account" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page).toHaveTitle("Sign in · Grade A+");
  await expect(email(page)).toBeFocused();
  await expect(page.getByText("Forgot your password? Ask a Grade A+ admin")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Create an account");
  await expect(page).toHaveTitle("Create an account · Grade A+");
  // Sign-up is open, so the form is an email, a username, and a password, and nothing on the page mentions a code.
  await expect(main.locator("form").locator("input:not([type=hidden])")).toHaveCount(3);
  expect(await page.content()).not.toMatch(/join.?code|"code"/i);
  await expect(email(page)).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
});

test("a new student makes an account with only the keyboard and lands on the page they wanted", async ({
  page,
  visitor,
}) => {
  await page.goto("/c/sample-course?from=link");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fc%2Fsample-course%3Ffrom%3Dlink$/);
  await (await tabTo(page, "Create an account", "link")).press("Enter");
  await expect(email(page)).toBeFocused();
  await expect(email(page)).toHaveAccessibleDescription("");
  await page.keyboard.type(visitor.email.toUpperCase());
  await page.keyboard.press("Tab");
  await expect(username(page)).toBeFocused();
  await expect(username(page)).toHaveAccessibleDescription("Other people see it.");
  await page.keyboard.type("Night Owl");
  await page.keyboard.press("Tab");
  await expect(passwordField(page)).toBeFocused();
  await expect(passwordField(page)).toHaveAccessibleDescription("At least 8 characters.");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Show password" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(create(page)).toBeFocused();
  await page.keyboard.press("Enter");

  // Straight there, with no setup in between.
  await expect(page).toHaveURL(/\/c\/sample-course\?from=link$/);
  const { id } = (await findUser(visitor.email))!;
  const saved = await admin.from("profiles").select("nickname, visible, onboarded_at").eq("id", id).single();
  expect(saved.data).toEqual({ nickname: "Night Owl", visible: true, onboarded_at: expect.any(String) });
  await expect(page.getByText(visitor.email.split("@")[0]!)).toHaveCount(0);
  const cookies = (await page.context().cookies()).filter((c) => /^(sb-|known)/.test(c.name));
  expect(cookies.length).toBeGreaterThan(1);
  for (const c of cookies) expect([c.httpOnly, c.sameSite], c.name).toEqual([true, "Lax"]);
  // They stay signed in after the browser closes.
  for (const c of cookies) expect(c.expires, c.name).toBeGreaterThan(Date.now() / 1000 + 300 * 86_400);
  await page.goto("/");
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByLabel(/^Account menu/)).toBeVisible();
});

test("a username follows the nickname rules, and a refused one makes no account", async ({
  page,
  visitor,
}) => {
  for (const [nickname, why] of [
    ["<b>Sam</b>", "Use letters, numbers, spaces, periods, dashes, or underscores."],
    ["sam@bcp.org", "Use letters, numbers, spaces, periods, dashes, or underscores."],
    ["   ", "Nicknames are 2 to 24 characters."],
    ["Grade A Team", "That name is reserved."],
    ["s h i t", "Pick a different nickname."],
  ] as const) {
    await signUp(page, visitor.email, { nickname });
    await expect(alert(page), nickname).toHaveText(why);
    await expect(username(page)).toBeFocused();
    await expect(username(page)).toHaveValue(nickname);
    await expect(username(page)).toHaveAttribute("aria-invalid", "true");
    await expect(passwordField(page)).toHaveValue(PASSWORD);
    expect(await findUser(visitor.email)).toBeUndefined();
  }
  await expectAccessible(page);
  await username(page).fill(" Sam_2.0-ok ");
  await create(page).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  const { id } = (await findUser(visitor.email))!;
  const saved = await admin.from("profiles").select("nickname").eq("id", id).single();
  expect(saved.data).toEqual({ nickname: "Sam_2.0-ok" });
});

test("an account whose username didn't get saved asks for one at sign-in", async ({ page, visitor }) => {
  await makeAccount(visitor.email, { onboarded_at: null, nickname: "Student" });
  await signIn(page, visitor.email, "/courses");
  await expect(page).toHaveURL(/\/onboarding\?next=%2Fcourses$/);
  await expect(page.getByLabel("Nickname")).toHaveValue("");
  await page.getByLabel("Nickname").fill("Night Owl");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/:\d+\/courses$/);
});

test("an account made with sign-up open has the same limits as any other", async ({ page, visitor }) => {
  await signUp(page, visitor.email, { next: "/c/sample-course/u2/community" });
  await expect(page).toHaveURL(/:\d+\/c\/sample-course\/u2\/community$/);
  const { id } = (await findUser(visitor.email))!;
  const post = (body: string) =>
    admin.rpc("create_comment", {
      p_user: id,
      p_course: "sample-course",
      p_unit: "sample-course.u2",
      p_topic: null,
      p_parent: null,
      p_kind: "general",
      p_body: body,
    });
  expect((await post("The first post")).data).toHaveProperty("id");
  expect((await post("A second, right after")).data).toEqual({ error: "too_fast" });
  // An admin can stop it like any other.
  const boss = await makeUser("boss", { role: "admin" });
  try {
    await admin.rpc("admin_mute", { p_admin: boss.id, p_user: id, p_days: 7, p_note: "Test" });
    expect((await post("While muted")).data).toMatchObject({ error: "muted" });
  } finally {
    await removeUser(boss);
    await admin.from("comments").delete().eq("user_id", id);
  }
});

test("a returning student goes back to the page they asked for", async ({ page, visitor }) => {
  await makeAccount(visitor.email);
  await page.goto("/c/sample-course?from=link");
  await expect(email(page)).toBeFocused();
  await page.keyboard.type(` ${visitor.email.toUpperCase()} `);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/c\/sample-course\?from=link$/);
});

test("only a plain @bcp.org address works, in both views", async ({ page, visitor }) => {
  const name = visitor.email.split("@")[0]!;
  for (const typed of [
    `${name}@gmail.com`,
    `${name}@sub.bcp.org`,
    `${name}@bcp.org.evil.com`,
    `${name}+1@bcp.org`,
  ])
    for (const send of [signUp, signIn]) {
      await send(page, typed);
      await expect(alert(page), typed).toHaveText(ONLY_BCP);
      await expect(email(page)).toBeFocused();
      await expect(email(page)).toHaveValue(typed);
      expect(await findUser(typed), typed).toBeUndefined();
    }
});

test("weak passwords are refused with a reason, and a password never shows up anywhere else", async ({
  page,
  visitor,
}) => {
  const sent: string[] = [];
  page.on("request", (r) => sent.push(r.url()));
  const spoken: string[] = [];
  page.on("console", (m) => spoken.push(m.text()));
  const name = visitor.email.split("@")[0]!;
  for (const [password, why] of [
    ["Password2027!", "Too easy to guess. Try a few random words."],
    [`${name}-river-otter`, "Leave your name out of your password."],
    ["river otter piano ".repeat(5), "Use 72 characters or fewer. Accents and emoji count as more than one."],
  ] as const) {
    await signUp(page, visitor.email, { password });
    await expect(alert(page)).toHaveText(why);
    await expect(passwordField(page)).toBeFocused();
    await expect(passwordField(page)).toHaveValue(password);
    expect(await page.content()).not.toContain(password);
  }
  // The browser stops this one first. Sent anyway, the server does.
  await passwordField(page).fill("short");
  await page
    .locator("form")
    .first()
    .evaluate((form: HTMLFormElement) => (form.noValidate = true));
  await create(page).click();
  await expect(alert(page)).toHaveText("Use at least 8 characters.");
  expect(await findUser(visitor.email)).toBeUndefined();

  // Eight is enough, for us and for Supabase.
  await passwordField(page).fill(EIGHT);
  await create(page).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  for (const text of [...sent, ...spoken]) {
    expect(decodeURIComponent(text)).not.toContain(EIGHT);
    expect(decodeURIComponent(text)).not.toContain(visitor.email);
  }
});

test("the forms work with password managers, pasting, and the Show button", async ({ page, visitor }) => {
  await page.goto("/sign-in");
  await expect(email(page)).toHaveAttribute("autocomplete", "username");
  await expect(passwordField(page)).toHaveAttribute("autocomplete", "current-password");
  await page.goto("/sign-in?view=create");
  await expect(email(page)).toHaveAttribute("autocomplete", "username");
  await expect(username(page)).toHaveAttribute("autocomplete", "nickname");
  await expect(passwordField(page)).toHaveAttribute("autocomplete", "new-password");

  // 72 characters is the most bcrypt reads. Pasted in whole, not cut short.
  const long = "river otter piano lamp cactus waffle trombone moss cabinet window kettle";
  expect(long).toHaveLength(72);
  await email(page).fill(visitor.email);
  await username(page).fill("Night Owl");
  await passwordField(page).evaluate((field: HTMLInputElement, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    if (!field.dispatchEvent(event)) throw new Error("This field blocks pasting");
  }, long);
  await passwordField(page).focus();
  await page.keyboard.insertText(long);
  await expect(passwordField(page)).toHaveValue(long);

  await page.getByRole("button", { name: "Show password" }).click();
  await expect(passwordField(page)).toHaveAttribute("type", "text");
  await expect(passwordField(page)).toHaveValue(long);
  await expectAccessible(page);
  // It has to be a password input again when the form is sent, or the browser won't offer to save it.
  const typeWhenSent = page.evaluate(
    () =>
      new Promise<string>((done) => {
        new MutationObserver(() => done(document.querySelector<HTMLInputElement>("#password")!.type)).observe(
          document.querySelector("#password")!,
          { attributes: true, attributeFilter: ["type"] },
        );
      }),
  );
  await create(page).click();
  expect(await typeWhenSent).toBe("password");
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.context().clearCookies();
  await signIn(page, visitor.email, "/", `${long}x`);
  await expect(alert(page)).toHaveText(WRONG);
  await fillSignIn(page, visitor.email, long);
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("a wrong email and a wrong password look the same and take as long", async ({ page, visitor }) => {
  await makeAccount(visitor.email);
  const nobody = visitor.email.replace("visitor", "nobody");
  const times: Record<string, number[]> = { [visitor.email]: [], [nobody]: [] };
  try {
    for (let i = 0; i < 4; i++)
      for (const who of [visitor.email, nobody]) {
        await page.goto("/sign-in");
        await email(page).fill(who);
        await passwordField(page).fill("not-their-password-9");
        const answered = page.waitForResponse((r) => r.request().method() === "POST");
        const from = Date.now();
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await (await answered).finished();
        times[who]!.push(Date.now() - from);
        await expect(alert(page)).toHaveText(WRONG);
        await expect(passwordField(page)).toBeFocused();
      }
    for (const list of Object.values(times)) expect(Math.min(...list)).toBeGreaterThanOrEqual(600);
    const [known, unknown] = Object.values(times).map((list) => Math.min(...list));
    expect(Math.abs(known! - unknown!)).toBeLessThan(80);
    expect(await readSession(page.context())).toBeNull();
  } finally {
    await forget({ ...visitor, email: nobody });
  }
});

test("an email that's taken says so, and its password doesn't change", async ({ page, visitor }) => {
  await makeAccount(visitor.email);
  await signUp(page, visitor.email, { password: "another-cactus-waffle-7" });
  await expect(alert(page)).toHaveText(
    "That email already has an account. Sign in instead. If you didn't make it, tell a Grade A+ admin.",
  );
  await expect(email(page)).toBeFocused();
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await fillSignIn(page, visitor.email, "another-cactus-waffle-7");
  await expect(alert(page)).toHaveText(WRONG);
  await fillSignIn(page, visitor.email);
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("guessing a password runs out of tries, but doesn't lock the student out of their own computer", async ({
  page,
  visitor,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await makeAccount(visitor.email);
  await signIn(page, visitor.email);
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.getByLabel(/^Account menu/).click();
  await page.getByRole("banner").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();

  // A classmate on the same network has used up the tries for this email. Even the right password waits.
  await setCount("signInEmail", visitor.email, 10, 10 * MINUTE);
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-real-ip": visitor.ip } });
  const classmate = await context.newPage();
  await signIn(classmate, visitor.email);
  await expect(alert(classmate)).toHaveText(TOO_MANY);
  expect(await readSession(context)).toBeNull();
  // None of that used up the network's tries, which the rest of the class needs. The 1 is the student's own.
  expect(await counted("signInIp", visitor.ip)).toBe(1);
  // A made-up cookie doesn't make a computer one of the student's own.
  await context.addCookies([{ name: "known", value: "x".repeat(43), domain: "localhost", path: "/" }]);
  await signIn(classmate, visitor.email);
  await expect(alert(classmate)).toHaveText(TOO_MANY);
  await context.close();

  // The student's own computer has its own tries, even when the whole network is out.
  await setCount("signInIp", visitor.ip, 300, 10 * MINUTE);
  await signIn(page, visitor.email);
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("one network can't try passwords or make accounts without end", async ({ page, visitor }) => {
  test.setTimeout(90_000);
  await setCount("createIp", visitor.ip, 300, HOUR);
  await signUp(page, visitor.email);
  await expect(alert(page)).toHaveText(
    "A lot of accounts were just made on this network. Try again in an hour.",
  );
  expect(await findUser(visitor.email)).toBeUndefined();

  await makeAccount(visitor.email);
  await setCount("signInIp", visitor.ip, 300, 10 * MINUTE);
  await signIn(page, visitor.email);
  await expect(alert(page)).toHaveText(TOO_MANY);
  // A network that's out of tries can't use up this student's.
  expect(await counted("signInEmail", visitor.email)).toBe(0);
});

for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/..//evil.example"])
  test(`signing in never follows ${next}`, async ({ page, visitor, baseURL }) => {
    const left: string[] = [];
    page.on("request", (r) => !r.url().startsWith(baseURL!) && left.push(r.url()));
    await signUp(page, visitor.email, { next });
    await expect(page).toHaveURL(`${baseURL}/`);
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL(`${baseURL}/`);
    expect(left).toEqual([]);
  });

test("signing in works before the page's scripts load, with nothing in the address", async ({
  visitor,
  browser,
  baseURL,
}) => {
  await makeAccount(visitor.email);
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    extraHTTPHeaders: { "x-real-ip": visitor.ip },
  });
  const page = await context.newPage();
  await signIn(page, visitor.email, "/settings", "not-their-password-9");
  await expect(alert(page)).toHaveText(WRONG);
  await expect(email(page)).toHaveValue(visitor.email);
  expect(page.url()).not.toContain("password-9");
  expect(await page.content()).not.toContain("password-9");
  await fillSignIn(page, visitor.email);
  await expect(page).toHaveURL(/\/settings$/);
  await context.close();
});

// Anything but a complete setting has to mean nobody gets an account.
for (const [what, settings] of [
  ["SIGN_UP isn't set", { SIGN_UP: "", JOIN_CODE: "long-enough-code" }],
  ["there's no join code", { SIGN_UP: "code", JOIN_CODE: "" }],
  ["the join code is too short", { SIGN_UP: "code", JOIN_CODE: "bells27" }],
  ["SIGN_UP is a typo", { SIGN_UP: "Open", JOIN_CODE: "" }],
] as const)
  test(`sign-up is closed when ${what}`, async ({ page, visitor }, info) => {
    test.skip(info.project.name === "phone", "One pass is enough.");
    test.setTimeout(120_000);
    await withSettings(settings, async (site) => {
      await page.goto(`${site}/sign-in?view=create`);
      const main = page.getByRole("main");
      await expect(main.getByText(CLOSED)).toBeVisible();
      await expect(main.locator("form, input, button")).toHaveCount(0);
      await expectAccessible(page);

      // Send the request there anyway, from a site where the form is open.
      await page.goto("/sign-in?view=create");
      await page.route("**/sign-in**", async (route) => {
        const request = route.request();
        if (request.method() !== "POST") return route.continue();
        const headers = { ...request.headers(), origin: site, host: new URL(site).host };
        await route.fulfill({ response: await route.fetch({ url: `${site}/sign-in`, headers }) });
      });
      await email(page).fill(visitor.email);
      await username(page).fill("Night Owl");
      await passwordField(page).fill(PASSWORD);
      await create(page).click();
      await expect(alert(page)).toHaveText(CLOSED);
      expect(await findUser(visitor.email)).toBeUndefined();
      await page.unroute("**/sign-in**");

      // Students who have an account still get in.
      await makeAccount(visitor.email);
      await page.goto(`${site}/sign-in`);
      await fillSignIn(page, visitor.email);
      await expect(page).toHaveURL(`${site}/`);
    });
  });
