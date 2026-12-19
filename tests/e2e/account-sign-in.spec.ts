import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import {
  askForCode,
  codeFrom,
  counted,
  enterCode,
  findUser,
  forget,
  mailTo,
  readSession,
  roomInWindow,
  setCount,
  signInWithCode,
  spend,
  sql,
  tabTo,
  test,
} from "../support/account";
import { admin, expect, expectAccessible } from "../support/e2e";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const ONLY_BCP = "Grade A+ is only for @bcp.org accounts. Try again with your school account.";
const SLOW = "Slow down a little and try again in a minute.";
const WRONG = "That code didn't work. Check it, or ask for a new one.";
const TOO_MANY = "Too many tries. Wait 10 minutes, then ask for a new code.";
const codeField = (page: Page) => page.getByLabel("6-digit code");
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const wrongFor = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

test("a new student makes an account using only the keyboard, and lands in setup", async ({
  page,
  visitor,
}) => {
  await page.goto("/sign-in");
  await expectAccessible(page);
  // Ready to type, with no extra click. A screen reader hears how accounts work along with the field's name.
  const field = page.getByLabel("School email");
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(/first time here.+creates your account.+no password/);
  await page.keyboard.type(visitor.email.toUpperCase());
  await page.keyboard.press("Enter");
  await expect(codeField(page)).toBeFocused();
  await expect(page.getByText(`We sent it to ${visitor.email}.`)).toBeVisible();
  await expectAccessible(page);
  const code = await codeFrom(visitor.email);

  // Asking for a code isn't enough: there's no session, and the account isn't confirmed.
  expect(await readSession(page.context())).toBeNull();
  expect((await findUser(visitor.email))!.email_confirmed_at).toBeFalsy();

  await page.keyboard.type(wrongFor(code));
  await page.keyboard.press("Enter");
  await expect(alert(page)).toHaveText(WRONG);
  await expect(codeField(page)).toHaveValue("");
  await expect(codeField(page)).toBeFocused();
  await expectAccessible(page);

  await page.keyboard.type(`${code.slice(0, 3)} ${code.slice(3)}`);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/onboarding$/);
  // We have no name for them, so nothing from their email becomes one.
  await expect(page.getByLabel("Nickname")).toHaveValue("");
  await expect(page.getByText(visitor.email.split("@")[0]!)).toHaveCount(0);
  const { id } = (await findUser(visitor.email))!;
  const saved = await admin.from("profiles").select("nickname").eq("id", id).single();
  expect(saved.data).toEqual({ nickname: "Student" });
  const cookies = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(cookies.length).toBeGreaterThan(0);
  for (const c of cookies) expect([c.httpOnly, c.sameSite], c.name).toEqual([true, "Lax"]);
});

test("a returning student goes back to the page they asked for", async ({ page, visitor }) => {
  const made = await admin.auth.admin.createUser({ email: visitor.email, email_confirm: true });
  const onboarded = { onboarded_at: new Date().toISOString() };
  await admin.from("profiles").update(onboarded).eq("id", made.data.user!.id);
  await page.goto("/c/sample-course?from=link");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fc%2Fsample-course%3Ffrom%3Dlink$/);
  await page.getByLabel("School email").fill(visitor.email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(codeField(page)).toBeVisible();
  await enterCode(page, await codeFrom(visitor.email));
  await expect(page).toHaveURL(/\/c\/sample-course\?from=link$/);
});

test("the landing page has one way in, for new and returning students", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByRole("link")).toHaveCount(1);
  await main.getByRole("link", { name: "Sign in or create an account" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel("School email")).toBeFocused();
  await expect(page.getByRole("button")).toHaveCount(1);
});

test("the site never says whether an email has an account", async ({ page, visitor }) => {
  const steps = async () => {
    const seen: string[] = [];
    const look = async () => seen.push(await page.getByRole("main").innerText());
    await askForCode(page, visitor.email);
    await expect(codeField(page)).toBeFocused();
    await look();
    await enterCode(page, "000000");
    await expect(alert(page)).toHaveText(WRONG);
    await look();
    return seen;
  };
  const without = await steps();
  await forget(visitor);
  await admin.auth.admin.createUser({ email: visitor.email, email_confirm: true });
  expect(await steps()).toEqual(without);
});

test("a code works once, and a newer code replaces it", async ({ page, visitor, browser, baseURL }) => {
  await askForCode(page, visitor.email);
  await expect(codeField(page)).toBeVisible();
  const first = await codeFrom(visitor.email);
  await page.waitForTimeout(1100); // Supabase sends one email a second to an address.
  await page.getByRole("button", { name: "Send a new code" }).click();
  const second = await codeFrom(visitor.email, 2);
  expect(second).not.toBe(first);
  await enterCode(page, first);
  await expect(alert(page)).toHaveText(WRONG);

  // A second browser is also waiting for a code.
  const other = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-real-ip": visitor.ip } });
  const tab = await other.newPage();
  await page.waitForTimeout(1100);
  await askForCode(tab, visitor.email);
  await expect(codeField(tab)).toBeVisible();
  const third = await codeFrom(visitor.email, 3);
  await enterCode(page, third);
  await expect(page).toHaveURL(/\/onboarding$/);
  await enterCode(tab, third);
  await expect(alert(tab)).toHaveText(WRONG);
  expect(await readSession(other)).toBeNull();
  await other.close();
});

test("a code stops working after 10 minutes", async ({ page, visitor }) => {
  await askForCode(page, visitor.email);
  const code = await codeFrom(visitor.email);
  // Make the code 10 minutes older instead of waiting.
  const id = (await findUser(visitor.email))!.id;
  sql(
    `update auth.users set confirmation_sent_at = confirmation_sent_at - interval '601 seconds' where id = '${id}'`,
  );
  await enterCode(page, code);
  await expect(alert(page)).toHaveText(WRONG);
  expect(await readSession(page.context())).toBeNull();
});

test("only a plain @bcp.org address gets a code", async ({ page, visitor }) => {
  const name = visitor.email.split("@")[0]!;
  const refused = [
    `${name}@gmail.com`,
    `${name}@sub.bcp.org`,
    `${name}@bcp.org.evil.com`,
    `${name}+1@bcp.org`,
  ];
  await page.goto("/sign-in");
  for (const email of refused) {
    await page.getByLabel("School email").fill(email);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(alert(page), email).toHaveText(ONLY_BCP);
    await expect(page.getByLabel("School email")).toHaveValue(email);
    expect(await mailTo(email), email).toEqual([]);
    expect(await findUser(email), email).toBeUndefined();
    await page.reload();
  }
});

test("a mistyped address can be fixed from the code step", async ({ page, visitor }) => {
  const typo = visitor.email.replace("visitor", "vistor");
  try {
    await askForCode(page, typo);
    await expect(codeField(page)).toBeFocused();
    await codeField(page).fill("123");
    await tabTo(page, "Change email");
    await page.keyboard.press("Enter");
    const field = page.getByLabel("School email");
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(typo);
    await expect(alert(page)).toHaveCount(0);
    await expectAccessible(page);
    await field.fill(visitor.email);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(page.getByText(`We sent it to ${visitor.email}.`)).toBeVisible();
    await enterCode(page, await codeFrom(visitor.email));
    await expect(page).toHaveURL(/\/onboarding$/);
  } finally {
    await forget({ ...visitor, email: typo });
  }
});

test("an address gets 3 codes in 15 minutes, and asking again doesn't lose the last one", async ({
  page,
  visitor,
}) => {
  test.setTimeout(90_000);
  await roomInWindow(15 * MINUTE, 40);
  await askForCode(page, visitor.email);
  await codeFrom(visitor.email, 1);
  for (const n of [2, 3]) {
    await page.waitForTimeout(1100);
    await page.getByRole("button", { name: "Send a new code" }).click();
    await codeFrom(visitor.email, n);
  }
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(alert(page)).toHaveText(SLOW);
  const code = await codeFrom(visitor.email, 3);
  await enterCode(page, code);
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("5 tries at a code, then even the right one is refused", async ({ page, visitor }) => {
  test.setTimeout(90_000);
  await roomInWindow(10 * MINUTE, 40);
  await askForCode(page, visitor.email);
  const code = await codeFrom(visitor.email);
  for (let i = 0; i < 5; i++) {
    const answered = page.waitForResponse((r) => r.request().method() === "POST");
    await enterCode(page, wrongFor(code));
    await (await answered).finished();
    await expect(alert(page)).toHaveText(WRONG);
    await expect(codeField(page)).toHaveValue("");
  }
  await enterCode(page, code);
  await expect(alert(page)).toHaveText(TOO_MANY);
  expect(await readSession(page.context())).toBeNull();
});

test("one network address can't ask for, or guess, codes without end", async ({ page, visitor }) => {
  test.setTimeout(90_000);
  await setCount("verifyIp", visitor.ip, 300, HOUR);
  await askForCode(page, visitor.email);
  const code = await codeFrom(visitor.email);
  await enterCode(page, code);
  await expect(alert(page)).toHaveText(TOO_MANY);
  // The student's own tries are still there, so another network can use the code.
  expect(await counted("verifyEmail", visitor.email)).toBe(0);

  await setCount("codeIp", visitor.ip, 100, HOUR);
  await askForCode(page, visitor.email);
  await expect(alert(page)).toHaveText(SLOW);
  expect(await mailTo(visitor.email)).toHaveLength(1);
  expect(await counted("codeEmail", visitor.email)).toBe(1);
});

test("a class on one network can all sign in, whatever one email has used up", async ({ page, visitor }) => {
  test.setTimeout(90_000);
  // 99 codes and 299 tries came from this address already this hour.
  await setCount("codeIp", visitor.ip, 99, HOUR);
  await setCount("verifyIp", visitor.ip, 299, HOUR);
  const flooded = { ...visitor, email: visitor.email.replace("visitor", "flooded") };
  try {
    await spend("codeEmail", flooded.email, 3, 15 * MINUTE);
    await askForCode(page, flooded.email);
    await expect(alert(page)).toHaveText(SLOW);
    expect(await counted("codeIp", visitor.ip)).toBe(99);
    await signInWithCode(page, visitor.email);
    await expect(page).toHaveURL(/\/onboarding$/);
  } finally {
    await forget(flooded);
  }
});

test("an address gets 10 codes a day", async ({ page, visitor }) => {
  await spend("codeEmailDay", visitor.email, 10, 24 * 60 * MINUTE);
  await askForCode(page, visitor.email);
  await expect(alert(page)).toHaveText(SLOW);
  expect(await mailTo(visitor.email)).toEqual([]);
});

for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/..//evil.example"])
  test(`signing in never follows ${next}`, async ({ page, visitor, baseURL }) => {
    const left: string[] = [];
    page.on("request", (r) => !r.url().startsWith(baseURL!) && left.push(r.url()));
    await signInWithCode(page, visitor.email, next);
    await expect(page).toHaveURL(`${baseURL}/onboarding`);
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL(`${baseURL}/onboarding`);
    expect(left).toEqual([]);
  });

test("until sign-in opens, the page has no form and the server refuses", async ({ page, visitor }) => {
  test.setTimeout(90_000);
  // Same build, run the way the live site is: without EMAIL_CODE_ENABLED.
  const port = await new Promise<number>((done) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
  const off = `http://localhost:${port}`;
  const server = spawn("pnpm", ["exec", "next", "start", "-p", String(port)], {
    env: { ...process.env, EMAIL_CODE_ENABLED: "" },
    detached: true,
    stdio: "ignore",
  });
  try {
    await expect
      .poll(
        () =>
          fetch(`${off}/sign-in`).then(
            (r) => r.status,
            () => 0,
          ),
        { timeout: 60_000 },
      )
      .toBe(200);
    await page.goto(`${off}/sign-in`);
    await expect(page.getByRole("main")).toHaveText(/^Sign-in isn't open yet\.\s*Check back soon\.$/, {
      useInnerText: true,
    });
    await expect(page.locator("form, input, button")).toHaveCount(0);
    await expectAccessible(page);

    // Send the form's requests there anyway: one with a code that's still good, and one for a new code.
    await askForCode(page, visitor.email);
    const code = await codeFrom(visitor.email);
    await page.route("**/sign-in**", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      const headers = { ...request.headers(), origin: off, host: `localhost:${port}` };
      await route.fulfill({ response: await route.fetch({ url: `${off}/sign-in`, headers }) });
    });
    await enterCode(page, code);
    await expect(alert(page)).toHaveText("Sign-in isn't open yet. Check back soon.");
    expect(await readSession(page.context())).toBeNull();
    await askForCode(page, visitor.email);
    await expect(alert(page)).toHaveText("Sign-in isn't open yet. Check back soon.");
    expect(await mailTo(visitor.email)).toHaveLength(1);
  } finally {
    process.kill(-server.pid!);
  }
});
