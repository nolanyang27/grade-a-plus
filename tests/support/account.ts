// Helpers for the account tests: email codes from the local inbox, session cookies, and rate-limit counters.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { createChunks } from "@supabase/ssr";
import type { Session } from "@supabase/supabase-js";
import { expect, test as base } from "./e2e";
import { admin, removeUser } from "./local";

const MAIL = "http://127.0.0.1:55324/api/v1";
const COOKIE = `sb-${new URL(process.env.SUPABASE_URL!).hostname.split(".")[0]}-auth-token`;

/** Runs on the local stack only. Use it for what the admin API can't do, and only on rows this test made. */
export const sql = (query: string) =>
  execFileSync("pnpm", ["exec", "supabase", "db", "query", "-o", "json", query], { stdio: "pipe" });

type Mail = { ID: string; Subject: string };
export async function mailTo(email: string): Promise<Mail[]> {
  const found = await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  return ((await found.json()) as { messages: Mail[] }).messages;
}

/** Waits for the nth email to this address and returns the code in it. Newest comes first. */
export async function codeFrom(email: string, nth = 1): Promise<string> {
  await expect.poll(async () => (await mailTo(email)).length, { timeout: 15_000 }).toBe(nth);
  const [newest] = await mailTo(email);
  expect(newest!.Subject).toBe("Your Grade A+ code");
  const { Text } = (await (await fetch(`${MAIL}/message/${newest!.ID}`)).json()) as { Text: string };
  return /\b\d{6}\b/.exec(Text)![0];
}

export async function findUser(email: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const user = data.users.find((u) => u.email === email);
    if (user || data.users.length < 200) return user;
  }
}

/** The same key lib/rate-limit.ts uses. */
const limitKey = (limit: string, who: string) =>
  `${limit}:${createHash("sha256").update(who.toLowerCase()).digest("hex").slice(0, 32)}`;

/** Counts `times` uses, as if this address or email had already made them. */
export async function spend(limit: string, who: string, times: number, seconds: number) {
  await roomInWindow(seconds);
  const args = { p_key: limitKey(limit, who), p_max: 1000, p_window_seconds: seconds };
  for (let i = 0; i < times; i++) expect((await admin.rpc("check_rate_limit", args)).error).toBeNull();
}

const windowStart = (seconds: number) =>
  new Date(Math.floor(Date.now() / 1000 / seconds) * seconds * 1000).toISOString();
/** The same as spend(), in one step, for limits too big to count up to. */
export async function setCount(limit: string, who: string, count: number, seconds: number) {
  await roomInWindow(seconds, 45);
  const row = { key: limitKey(limit, who), window_start: windowStart(seconds), count };
  expect((await admin.from("rate_limits").upsert(row)).error).toBeNull();
}
/** How many uses this address or email has on record. */
export async function counted(limit: string, who: string): Promise<number> {
  const { data, error } = await admin.from("rate_limits").select("count").eq("key", limitKey(limit, who));
  expect(error).toBeNull();
  return data!.reduce((n, row) => n + row.count, 0);
}

/** Limits count in fixed windows. If this one is about to end, wait for the next so a test can't straddle two. */
export async function roomInWindow(seconds: number, need = 20) {
  const left = seconds - ((Date.now() / 1000) % seconds);
  if (left < need) await new Promise((done) => setTimeout(done, (left + 1) * 1000));
}

const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies())
    .filter((c) => c.name === COOKIE || c.name.startsWith(`${COOKIE}.`))
    .sort((a, b) => a.name.localeCompare(b.name));

export async function readSession(context: BrowserContext): Promise<Session | null> {
  const value = (await sessionCookies(context)).map((c) => c.value).join("");
  return value ? JSON.parse(Buffer.from(value.replace("base64-", ""), "base64url").toString()) : null;
}

/**
 * Puts the browser where it would be an hour later: the access token has run out and only the refresh token is good.
 * The changed token also has a broken signature, so a page that loads can't have used it.
 */
export async function expireAccess(context: BrowserContext): Promise<Session> {
  const session = (await readSession(context))!;
  const past = Math.floor(Date.now() / 1000) - 60;
  const [head, body, signature] = session.access_token.split(".");
  const claims = { ...JSON.parse(Buffer.from(body!, "base64url").toString()), exp: past };
  session.access_token = [head, Buffer.from(JSON.stringify(claims)).toString("base64url"), signature].join(
    ".",
  );
  session.expires_at = past;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  for (const old of await sessionCookies(context)) await context.clearCookies({ name: old.name });
  await context.addCookies(
    createChunks(COOKIE, value).map((c) => ({
      ...c,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax" as const,
    })),
  );
  return session;
}

export type Visitor = { email: string; ip: string };

/** Removes the account, the emails, and the limit counters a made-up visitor left behind. */
export async function forget(visitor: Visitor) {
  const user = await findUser(visitor.email);
  if (user) await removeUser({ id: user.id } as Parameters<typeof removeUser>[0]);
  const IDs = (await mailTo(visitor.email)).map((m) => m.ID);
  if (IDs.length)
    await fetch(`${MAIL}/messages`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ IDs }),
    });
  const keys = [
    ...["codeIp", "verifyIp"].map((l) => limitKey(l, visitor.ip)),
    ...["codeEmail", "codeEmailDay", "verifyEmail"].map((l) => limitKey(l, visitor.email)),
  ];
  await admin.from("rate_limits").delete().in("key", keys);
}

/** `visitor` is a made-up student with no account yet, on their own network address. Everything is removed after. */
export const test = base.extend<{ visitor: Visitor }>({
  visitor: async ({ page }, run) => {
    const [a, b, c] = randomBytes(3);
    const visitor = {
      email: `test-visitor-${randomBytes(5).toString("hex")}@bcp.org`,
      ip: `10.${a}.${b}.${c}`,
    };
    await page.setExtraHTTPHeaders({ "x-real-ip": visitor.ip });
    await run(visitor);
    await forget(visitor);
  },
});

/** Asks for a code on the sign-in page. */
export async function askForCode(page: Page, email: string, next = "/") {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("School email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
}

export async function enterCode(page: Page, code: string) {
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** Signs in with an email code. `nth` is how many codes this address has now been sent. */
export async function signInWithCode(page: Page, email: string, next = "/", nth = 1) {
  await askForCode(page, email, next);
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  await enterCode(page, await codeFrom(email, nth));
}

/** The error shows beside this field, a screen reader hears it there, and the field has focus. */
export async function expectRefused(field: Locator, why: string) {
  await expect(field).toHaveAccessibleDescription(why);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
}

/** Presses Tab until this control has focus. Fails if the keyboard can't reach it. */
export async function tabTo(
  page: Page,
  name: string | RegExp,
  role: "button" | "textbox" | "checkbox" | "radio" = "button",
  within: Page | Locator = page,
) {
  const target = within.getByRole(role, { name, exact: typeof name === "string" });
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return target;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${name}`);
}
