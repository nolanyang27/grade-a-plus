// Helpers for the account tests: signing in and up, session cookies, and rate-limit counters.
import { createHash, randomBytes } from "node:crypto";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { createChunks } from "@supabase/ssr";
import type { Session } from "@supabase/supabase-js";
import { expect, test as base } from "./e2e";
import { admin, removeUser } from "./local";

/** Good enough for any made-up student here. The join code is the one scripts/local-env.sh writes. */
export const PASSWORD = "river-otter-piano-41";
export const JOIN_CODE = process.env.JOIN_CODE!;
const COOKIE = `sb-${new URL(process.env.SUPABASE_URL!).hostname.split(".")[0]}-auth-token`;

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

/** Removes the account and the limit counters a made-up visitor left behind. */
export async function forget(visitor: Visitor) {
  const user = await findUser(visitor.email);
  if (user) await removeUser({ id: user.id } as Parameters<typeof removeUser>[0]);
  const keys = [
    ...["signInIp", "joinIp", "createIp"].map((l) => limitKey(l, visitor.ip)),
    ...["signInEmail", "signInKnown"].map((l) => limitKey(l, visitor.email)),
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

/** Gives this email an account, as if they had signed up and finished setup on another computer. */
export async function makeAccount(email: string, profile: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  expect(error).toBeNull();
  const update = { onboarded_at: new Date().toISOString(), ...profile };
  expect((await admin.from("profiles").update(update).eq("id", data.user!.id)).error).toBeNull();
  return data.user!.id;
}

/** A password input has no role of its own, so it's found by its label. */
export const passwordField = (page: Page, label = "Password") => page.getByLabel(label, { exact: true });
const viewAt = (next: string, view = "") => `/sign-in?${view}next=${encodeURIComponent(next)}`;

/** Fills in the sign-in form that's on the page. */
export async function fillSignIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("School email").fill(email);
  await passwordField(page).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
export async function signIn(page: Page, email: string, next = "/", password = PASSWORD) {
  await page.goto(viewAt(next));
  await fillSignIn(page, email, password);
}

type SignUp = { next?: string; nickname?: string; password?: string; code?: string };
/** Opens the "Create an account" view, fills it in, and sends it. */
export async function signUp(page: Page, email: string, options: SignUp = {}) {
  const { next = "/", nickname = "Night Owl", password = PASSWORD, code = JOIN_CODE } = options;
  await page.goto(viewAt(next, "view=create&"));
  await page.getByLabel("School email").fill(email);
  await page.getByLabel("Username").fill(nickname);
  await passwordField(page).fill(password);
  if (await page.getByLabel("Join code").count()) await page.getByLabel("Join code").fill(code);
  await page.getByRole("button", { name: "Create account" }).click();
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
  role: "button" | "link" | "textbox" | "checkbox" | "radio" = "button",
  within: Page | Locator = page,
) {
  const target = within.getByRole(role, { name, exact: typeof name === "string" });
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return target;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${name}`);
}
