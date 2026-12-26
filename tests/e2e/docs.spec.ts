import type { Page } from "@playwright/test";
import { spend } from "../support/account";
import { admin, expect, expectAccessible, test } from "../support/e2e";

const PAGES = [
  { path: "/privacy", title: "Privacy", draft: true },
  { path: "/terms", title: "Terms", draft: true },
  { path: "/about", title: "About Bellcurve", draft: false },
  { path: "/community-guidelines", title: "Community guidelines", draft: false },
];

async function checkPages(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  for (const { path, title, draft } of PAGES) {
    expect((await page.goto(path))?.status(), path).toBe(200);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(page.getByText("This is a draft.")).toHaveCount(draft ? 1 : 0);
    await expectAccessible(page);
    const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(content, path).toBeLessThanOrEqual(screen!);
  }
  expect(problems).toEqual([]);
}

test("signed-out visitors can read every policy page", async ({ page }) => {
  await checkPages(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL("/privacy");
});

test("the policy pages say that nobody checks who owns an address", async ({ page }) => {
  for (const [path, words] of [
    ["/privacy", "We don't check that the address is yours"],
    ["/terms", "We don't check that an address belongs to the person who typed it."],
    ["/community-guidelines", "We don't check who people are."],
  ] as const) {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main, path).toContainText(words);
    await expect(main, path).not.toContainText(/join code|verified|confirmed student/i);
  }
});

test("signed-in students can read every policy page", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await checkPages(page);
});

test("the privacy page links to the controls it describes", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto("/privacy");
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/settings#data");
  for (const name of ["Download my data", "Delete my account"])
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel("Show me on leaderboards and in Community")).toBeVisible();
});

test("the download holds what the privacy page says, and nobody else's data", async ({ page, student }) => {
  const started = { user_id: student.id, kind: "game", ref: "match", expires_at: new Date().toISOString() };
  const { error } = await admin
    .from("activity_sessions")
    .insert({ ...started, choice_orders: { round: "ZQX-ANSWER-CANARY" } });
  expect(error).toBeNull();
  const report = {
    user_id: student.id,
    target_id: "sample-course.u1",
    kind: "typo",
    resolved_by: student.id,
  };
  expect((await admin.from("reports").insert(report)).error).toBeNull();
  await page.goto("/settings");
  const response = await page.request.get("/api/export");
  expect(response.status()).toBe(200);
  const text = await response.text();
  expect(text).not.toContain("ZQX-ANSWER-CANARY");
  const data = JSON.parse(text);
  expect(data.account.email).toBe(student.email);
  expect(data.profile).toMatchObject({ theme: "light", muted_until: null });
  expect(data.quiz_and_game_sessions).toHaveLength(1);
  expect(data.reports).toHaveLength(1);
  expect(text).not.toContain("resolved_by");
  expect(data.sign_in_records.signed_in_devices.length).toBeGreaterThan(0);
  expect(text).not.toContain("microsoft");
  for (const key of [
    "attempts",
    "comments",
    "comment_reports",
    "groups",
    "feedback",
    "class_requests",
    "study_time",
  ])
    expect(data[key], key).toEqual([]);
  expect(text.match(/[\w.+-]+@bcp\.org/g)!.every((email) => email === student.email)).toBe(true);
});

test("five downloads an hour, then a wait that isn't mistaken for being signed out", async ({
  page,
  student,
}) => {
  await spend("export", student.id, 4, 3600);
  expect((await page.request.get("/api/export")).status()).toBe(200);
  const refused = await page.request.get("/api/export");
  expect(refused.status()).toBe(429);
  expect(await refused.json()).toEqual({ error: "Too many downloads. Try again in an hour." });
});

test("a signed-out visitor can't download anything", async ({ page }) => {
  expect((await page.request.get("/api/export")).status()).toBe(401);
});
