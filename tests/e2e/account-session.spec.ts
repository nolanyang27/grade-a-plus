import type { Page } from "@playwright/test";
import { expireAccess, fillSignIn, makeAccount, readSession, signIn, test } from "../support/account";
import { admin, expect, expectAccessible, signInAs } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
/** What "Sign out everywhere" on another device, or Supabase itself, does. */
const revoke = async (page: Page) => {
  const { error } = await admin.auth.admin.signOut(
    (await readSession(page.context()))!.access_token,
    "global",
  );
  expect(error).toBeNull();
};

test("an expired access token refreshes without signing the student out", async ({ page, student }) => {
  await page.goto("/settings");
  const old = await expireAccess(page.context());
  await page.reload();
  await expect(heading(page, "Settings")).toBeVisible();
  const fresh = (await readSession(page.context()))!;
  expect(fresh.user.id).toBe(student.id);
  expect(fresh.refresh_token).not.toBe(old.refresh_token);
  expect(fresh.access_token).not.toBe(old.access_token);
  expect(fresh.expires_at).toBeGreaterThan(Date.now() / 1000 + 3000);
  for (const c of (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"))) {
    expect(c.httpOnly).toBe(true);
    expect(c.expires).toBeGreaterThan(Date.now() / 1000 + 300 * 86400);
  }
});

test("saving a form after the access token expires still works", async ({ page, student }) => {
  await page.goto("/settings");
  await expireAccess(page.context());
  await page.getByRole("textbox", { name: "Nickname" }).fill("Late Saver");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const { data } = await admin.from("profiles").select("nickname").eq("id", student.id).single();
  expect(data!.nickname).toBe("Late Saver");
});

test("many requests at once with an expired token all work, and the session lasts", async ({
  page,
  student,
}) => {
  test.setTimeout(60_000);
  await page.goto("/settings");
  for (let round = 0; round < 2; round++) {
    await expireAccess(page.context());
    const answers = await page.evaluate(async () => {
      const paths = [
        "/courses",
        "/review",
        "/settings",
        "/leaderboard",
        "/groups",
        "/api/export",
        "/",
        "/about",
      ];
      return Promise.all(
        [...paths, ...paths].map(async (path) => {
          const r = await fetch(path, { cache: "no-store" });
          const text = await r.text();
          return { path, status: r.status, at: new URL(r.url).pathname, bounced: text.includes("/sign-in?") };
        }),
      );
    });
    for (const a of answers) expect(a).toEqual({ path: a.path, status: 200, at: a.path, bounced: false });
    expect((await readSession(page.context()))!.user.id).toBe(student.id);
    // Supabase forgives reusing a refresh token for 10 seconds. After that, only the right one works.
    await page.waitForTimeout(11_000);
  }
  await expireAccess(page.context());
  await page.goto("/settings");
  await expect(heading(page, "Settings")).toBeVisible();
});

test("a revoked session goes to sign-in, then back to the same page", async ({ page, visitor }) => {
  await makeAccount(visitor.email);
  await signIn(page, visitor.email);
  await expect(page).toHaveURL(/:\d+\/$/);

  await revoke(page);
  await expireAccess(page.context());
  await page.goto("/c/sample-course/u1/learn?from=link");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fc%2Fsample-course%2Fu1%2Flearn%3Ffrom%3Dlink$/);
  expect(await readSession(page.context())).toBeNull();
  await expectAccessible(page);
  await fillSignIn(page, visitor.email);
  await expect(page).toHaveURL(/\/c\/sample-course\/u1\/learn\?from=link$/);
});

test("following a link with a revoked session remembers that page", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto("/settings");
  await revoke(page);
  await expireAccess(page.context());
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Leaderboard" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fleaderboard$/);
});

test("saving with a revoked session says so, keeps what they typed, and saves nothing", async ({
  page,
  student,
}) => {
  await page.goto("/settings");
  // Once the page is done loading, the save itself is the first request to find out.
  await page.waitForLoadState("networkidle");
  await revoke(page);
  await expireAccess(page.context());
  await page.getByRole("textbox", { name: "Nickname" }).fill("Too Late");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("You're signed out. Refresh the page and sign in again.")).toBeVisible();
  const { data } = await admin.from("profiles").select("nickname").eq("id", student.id).single();
  expect(data!.nickname).not.toBe("Too Late");
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("textbox", { name: "Nickname" })).toHaveValue("Too Late");
  await expect(page.getByText("You're signed out. Refresh the page and sign in again.")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
  expect(await readSession(page.context())).toBeNull();
});

test("a made-up session is refused everywhere", async ({ page, student }) => {
  // Signed in as one student, then the token is edited to name another.
  const other = await makeUser("other");
  try {
    await page.goto("/settings");
    const session = (await readSession(page.context()))!;
    const [head, body, signature] = session.access_token.split(".");
    const claims = {
      ...JSON.parse(Buffer.from(body!, "base64url").toString()),
      sub: other.id,
      email: other.email,
    };
    const forged = [head, Buffer.from(JSON.stringify(claims)).toString("base64url"), signature].join(".");
    const value = `base64-${Buffer.from(JSON.stringify({ ...session, access_token: forged })).toString("base64url")}`;
    const cookies = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
    for (const c of cookies) await page.context().clearCookies({ name: c.name });
    const name = cookies[0]!.name.replace(/\.\d+$/, "");
    const parts = value.match(/.{1,3000}/g)!;
    await page
      .context()
      .addCookies(
        parts.map((v, i) => ({ ...cookies[0]!, name: parts.length > 1 ? `${name}.${i}` : name, value: v })),
      );
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
    expect((await page.request.get("/api/export")).status()).toBe(401);
    expect(student.id).not.toBe(other.id);
  } finally {
    await removeUser(other);
  }
});

test("a signed-in student skips the sign-in page", async ({ page, student, baseURL }) => {
  expect(student.id).toBeTruthy();
  await page.goto("/sign-in?next=/courses");
  await expect(page).toHaveURL(`${baseURL}/courses`);
  for (const next of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page, next).toHaveURL(`${baseURL}/`);
  }
});

test("signing in on a second device doesn't sign out the first", async ({
  page,
  student,
  browser,
  baseURL,
}) => {
  const second = await browser.newContext({ baseURL });
  try {
    const tab = await second.newPage();
    const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email: student.email });
    const { anon } = await import("../support/local");
    const client = anon();
    await client.auth.verifyOtp({ token_hash: data.properties!.hashed_token, type: "magiclink" });
    await signInAs(tab, { ...student, client });
    await tab.goto("/settings");
    await expect(heading(tab, "Settings")).toBeVisible();
    await expireAccess(page.context());
    await page.goto("/settings");
    await expect(heading(page, "Settings")).toBeVisible();
  } finally {
    await second.close();
  }
});

test("a refresh whose answer never arrived doesn't sign the student out", async ({ page, student }) => {
  test.setTimeout(60_000);
  await page.goto("/settings");
  await expireAccess(page.context());
  const before = await page.context().cookies();
  // The server trades in the refresh token, but the browser never hears about it, as when a reload is cut off.
  await page.goto("/settings");
  await page.context().clearCookies();
  await page.context().addCookies(before);
  // Past the 10 seconds in which Supabase forgives using one twice.
  await page.waitForTimeout(12_000);
  await page.reload();
  await expect(heading(page, "Settings")).toBeVisible();
  expect((await readSession(page.context()))!.user.id).toBe(student.id);
});

test("closing the browser and opening it again keeps the student signed in", async ({
  page,
  visitor,
  browser,
  baseURL,
}) => {
  await makeAccount(visitor.email);
  await signIn(page, visitor.email);
  await expect(page).toHaveURL(/:\d+\/$/);
  const saved = await page.context().storageState();
  // Cookies without an end date are the ones a browser forgets when it closes.
  const kept = { ...saved, cookies: saved.cookies.filter((c) => c.expires > 0) };
  const reopened = await browser.newContext({ baseURL, storageState: kept });
  try {
    const tab = await reopened.newPage();
    await tab.goto("/courses");
    await expect(tab).toHaveURL(/\/courses$/);
    await tab.reload();
    await expect(tab).toHaveURL(/\/courses$/);
    expect((await readSession(reopened))!.user.email).toBe(visitor.email);
  } finally {
    await reopened.close();
  }
});
