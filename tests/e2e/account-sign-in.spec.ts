import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer, type AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import {
  askForCode,
  codeFrom,
  enterCode,
  findUser,
  forget,
  mailTo,
  readSession,
  roomInWindow,
  signInWithCode,
  spend,
  sql,
  tabTo,
  test,
} from "../support/account";
import { admin, expect, expectAccessible } from "../support/e2e";

const MINUTE = 60;
const ONLY_BCP = "Grade A+ is only for @bcp.org accounts. Try again with your school account.";
const SLOW = "Slow down a little and try again in a minute.";
const WRONG = "That code didn't work. Check it, or ask for a new one.";
const TOO_MANY = "Too many tries. Wait 10 minutes, then ask for a new code.";
const codeField = (page: Page) => page.getByLabel("6-digit code");
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const wrongFor = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

test("a new student signs in with an email code using only the keyboard, and lands in setup", async ({
  page,
  visitor,
}) => {
  await page.goto("/sign-in");
  await expectAccessible(page);
  await tabTo(page, "Use an email code instead");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("School email")).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.type(visitor.email.toUpperCase());
  await page.keyboard.press("Enter");
  await expect(codeField(page)).toBeFocused();
  await expect(page.getByText(`We sent it to ${visitor.email}.`)).toBeVisible();
  await expectAccessible(page);
  const code = await codeFrom(visitor.email);

  await page.keyboard.type(wrongFor(code));
  await page.keyboard.press("Enter");
  await expect(alert(page)).toHaveText(WRONG);
  await expect(codeField(page)).toHaveValue("");
  await expect(codeField(page)).toBeFocused();
  await expectAccessible(page);

  await page.keyboard.type(`${code.slice(0, 3)} ${code.slice(3)}`);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/onboarding$/);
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
  await page.getByRole("button", { name: "Use an email code instead" }).click();
  await page.getByLabel("School email").fill(visitor.email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(codeField(page)).toBeVisible();
  await enterCode(page, await codeFrom(visitor.email));
  await expect(page).toHaveURL(/\/c\/sample-course\?from=link$/);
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
  await page.getByRole("button", { name: "Use an email code instead" }).click();
  for (const email of refused) {
    await page.getByLabel("School email").fill(email);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(alert(page), email).toHaveText(ONLY_BCP);
    await expect(page.getByLabel("School email")).toHaveValue(email);
    expect(await mailTo(email), email).toEqual([]);
    expect(await findUser(email), email).toBeUndefined();
    await page.reload();
    await page.getByRole("button", { name: "Use an email code instead" }).click();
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
  await spend("verifyIp", visitor.ip, 20, 60 * MINUTE);
  await askForCode(page, visitor.email);
  await enterCode(page, await codeFrom(visitor.email));
  await expect(alert(page)).toHaveText(TOO_MANY);

  await spend("codeIp", visitor.ip, 9, 60 * MINUTE); // The code above was the first of 10.
  await askForCode(page, visitor.email);
  await expect(alert(page)).toHaveText(SLOW);
  expect(await mailTo(visitor.email)).toHaveLength(1);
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

/** What Microsoft sign-in ends with: a one-time code for /auth/callback. Made here from an email code. */
async function callbackCode(page: Page, email: string, back: string) {
  await askForCode(page, email);
  const hash = createHash("sha224")
    .update(email + (await codeFrom(email)))
    .digest("hex");
  const verify = new URL("/auth/v1/verify", process.env.SUPABASE_URL);
  verify.search = new URLSearchParams({
    token: `pkce_${hash}`,
    type: "magiclink",
    redirect_to: back,
  }).toString();
  // "signup" for an account that isn't confirmed yet.
  const tries = ["signup", "magiclink"];
  for (const type of tries) {
    verify.searchParams.set("type", type);
    const answer = await fetch(verify, { redirect: "manual" });
    const to = new URL(answer.headers.get("location")!);
    const code = to.searchParams.get("code");
    if (code) return { code, to };
  }
  throw new Error("Supabase didn't give a code");
}

test("the callback signs a student in and keeps them on this site", async ({ page, visitor, baseURL }) => {
  const { to, code } = await callbackCode(page, visitor.email, `${baseURL}/auth/callback?next=/courses`);
  expect([to.origin, to.pathname, to.searchParams.get("next")]).toEqual([
    baseURL,
    "/auth/callback",
    "/courses",
  ]);
  const answer = await page.request.get(`/auth/callback?code=${code}&next=//evil.example`, {
    maxRedirects: 0,
  });
  expect(answer.headers().location).toBe(`${baseURL}/`);
  expect((await readSession(page.context()))?.user.email).toBe(visitor.email);
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);
  // The code was good once.
  const again = await page.request.get(`/auth/callback?code=${code}&next=/courses`, { maxRedirects: 0 });
  expect(again.headers().location).toBe(`${baseURL}/sign-in?error=microsoft`);
});

test("the callback explains what went wrong", async ({ page }) => {
  await page.goto(
    `/auth/callback?error=server_error&error_description=${encodeURIComponent("Grade A+ is only for @bcp.org accounts.")}`,
  );
  await expect(page).toHaveURL(/\/sign-in\?error=domain$/);
  await expect(alert(page)).toHaveText(ONLY_BCP);
  await expect(page.getByRole("link", { name: "Use your school account" })).toHaveAttribute(
    "href",
    /switch=1/,
  );
  await expectAccessible(page);
  for (const query of ["", "?error=access_denied&error_description=The+user+said+no", "?code=made-up"]) {
    await page.goto(`/auth/callback${query}`);
    await expect(page).toHaveURL(/\/sign-in\?error=microsoft$/);
    await expect(alert(page)).toHaveText("Microsoft sign-in didn't finish. Try again.");
  }
  for (const [description, message] of [
    [
      "AADSTS90094: Administrator consent is required.",
      "The school has to approve Grade A+ first. Until it does, you can't sign in with Microsoft.",
    ],
    [
      "AADSTS65004: User declined to consent to access the app.",
      'Microsoft sign-in didn\'t finish. If it said "Need admin approval," the school has to approve Grade A+ first.',
    ],
  ] as const) {
    await page.goto(
      `/auth/callback?error=access_denied&error_description=${encodeURIComponent(description)}`,
    );
    await expect(alert(page)).toHaveText(message);
    await expect(page.getByText("That isn't a school account")).toHaveCount(0);
    await expectAccessible(page);
  }
  // Text in the address is never shown.
  await page.goto("/sign-in?error=Call+555-0100");
  await expect(page.getByText("555-0100")).toHaveCount(0);
});

/** Clicks a sign-in link and catches where our server sends the browser next. Nothing outside this computer is contacted. */
async function microsoftAddress(page: Page, name: string) {
  let location = "";
  await page.route("**/auth/microsoft**", async (route) => {
    const answer = await route.fetch({ maxRedirects: 0 });
    location = answer.headers().location!;
    const verifier = answer
      .headersArray()
      .find((h) => /^set-cookie$/i.test(h.name) && /code-verifier/.test(h.value));
    expect(verifier?.value).toMatch(/HttpOnly/i);
    await route.fulfill({ contentType: "text/html", body: "<title>Caught</title>" });
  });
  await page.getByRole("link", { name }).click();
  await expect(page).toHaveTitle("Caught");
  await page.unroute("**/auth/microsoft**");
  return new URL(location);
}

test("the Microsoft buttons start the right sign-in", async ({ page, visitor, baseURL }) => {
  expect(visitor.ip).toBeTruthy();
  const next = "/c/sample-course?from=link";
  for (const [path, button, back, prompt] of [
    ["/", "Continue with Microsoft", "/", null],
    [next, "Continue with Microsoft", next, null],
    [next, "Use a different account", next, "select_account"],
    ["/sign-in?error=domain", "Use your school account", "/", "select_account"],
    ["/sign-in?next=//evil.example", "Continue with Microsoft", "/", null],
  ] as const) {
    await page.goto(path);
    const url = await microsoftAddress(page, button);
    expect(url.origin + url.pathname).toBe(`${process.env.SUPABASE_URL}/auth/v1/authorize`);
    const q = url.searchParams;
    expect(q.get("provider")).toBe("azure");
    expect(q.get("scopes")).toBe("email");
    expect(q.get("domain_hint")).toBe("bcp.org");
    expect(q.get("prompt")).toBe(prompt);
    expect(q.get("code_challenge_method")).toBe("s256");
    expect(q.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    const to = new URL(q.get("redirect_to")!);
    expect(to.origin + to.pathname).toBe(`${baseURL}/auth/callback`);
    expect(to.searchParams.get("next")).toBe(back);
  }
});

test("starting a sign-in is limited to 10 a minute", async ({ page, visitor, baseURL }) => {
  await spend("signInIp", visitor.ip, 10, MINUTE);
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Continue with Microsoft" }).click();
  await expect(page).toHaveURL(`${baseURL}/sign-in?error=slow`);
  await expect(alert(page)).toHaveText(SLOW);
});

test("when email codes are off, the option is gone and the server refuses", async ({ page, visitor }) => {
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
    await expect(page.getByRole("link", { name: "Continue with Microsoft" })).toBeVisible();
    await expect(page.getByText(/email code/i)).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);

    // Send the form's request there anyway.
    await page.goto("/sign-in");
    await page.route("**/sign-in**", async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      const headers = { ...request.headers(), origin: off, host: `localhost:${port}` };
      await route.fulfill({ response: await route.fetch({ url: `${off}/sign-in`, headers }) });
    });
    await page.getByRole("button", { name: "Use an email code instead" }).click();
    await page.getByLabel("School email").fill(visitor.email);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(alert(page)).toHaveText("Email codes aren't available right now. Use Microsoft.");
    expect(await mailTo(visitor.email)).toEqual([]);
    expect(await findUser(visitor.email)).toBeUndefined();
  } finally {
    process.kill(-server.pid!);
  }
});

test("says sign-in isn't open while Microsoft is switched off", async ({ page }) => {
  // Microsoft is off in the local database, as it is on the live site until a founder adds the keys.
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Continue with Microsoft" }).click();
  await expect(page).toHaveURL(/\/sign-in\?error=closed$/);
  await expect(page.getByRole("alert").filter({ hasText: "Sign-in" })).toHaveText(
    "Sign-in isn't open yet. Check back soon.",
  );
});
