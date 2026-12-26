import type { Page } from "@playwright/test";
import { admin, expect, expectAccessible, signInAs, test } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";

const award = async (user: string, amount: number) => {
  const { error } = await admin.rpc("award_xp", {
    p_user: user,
    p_amount: amount,
    p_reason: "topic_quiz",
    p_ref: crypto.randomUUID(),
    p_course: "sample-course",
  });
  if (error) throw error;
};

/** Keeps the text of everything the browser receives except scripts, styles, fonts, and pictures. */
function record(page: Page) {
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (["document", "fetch", "xhr", "ping"].includes(r.request().resourceType()))
      bodies.push(r.text().catch(() => ""));
  });
  return async () => (await Promise.all(bodies)).join("\n");
}

const fits = async (page: Page) => {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(content).toBeLessThanOrEqual(screen!);
};

test("two students share a group until one is removed", async ({ page, student, browser, baseURL }) => {
  test.setTimeout(90_000);
  await admin.from("profiles").update({ nickname: "Maya R." }).eq("id", student.id);
  const friend = await makeUser("friend", { nickname: "Leo T." });
  const context = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  const theirs = await context.newPage();
  await signInAs(theirs, friend);
  const received = [record(page), record(theirs)];
  try {
    await award(student.id, 120);
    await award(friend.id, 45);

    await page.goto("/groups");
    await expect(page.getByText("You're not in any groups yet.")).toBeVisible();
    await expectAccessible(page);
    const name = page.getByLabel("Group name");
    await name.fill("shit group");
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page.getByText("Pick a different group name.")).toBeVisible();
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("shit group");
    await name.fill("Period 3 APUSH");
    await name.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Period 3 APUSH" })).toBeVisible();
    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
    await expect(page).toHaveTitle("Period 3 APUSH · Bellcurve");
    const url = page.url();
    const id = url.split("/").at(-1)!;
    const code = (await page.getByText(/^[A-Z0-9]{8}$/).textContent())!;

    await theirs.goto(url);
    await expect(theirs.getByRole("heading", { name: "That page doesn't exist" })).toBeVisible();
    await theirs.goto(`/leaderboard?group=${id}`);
    await expect(theirs.getByText("isn't available to you")).toBeVisible();

    await theirs.goto("/groups");
    const field = theirs.getByLabel("Invite code");
    for (const wrong of ["abc", "ZZZZ9999"]) {
      await field.fill(wrong);
      await theirs.getByRole("button", { name: "Join group" }).click();
      await expect(theirs.getByText("That code doesn't match a group.")).toBeVisible();
      await expect(field).toBeFocused();
    }
    await field.fill(`${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()}`);
    await theirs.getByRole("button", { name: "Join group" }).click();
    await expect(theirs.getByRole("heading", { level: 1, name: "Period 3 APUSH" })).toBeVisible();
    await expect(theirs.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
    await expect(theirs.getByRole("button", { name: "Delete group" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText("Together this week: 165 XP")).toBeVisible();
    const rows = page.getByRole("table").getByRole("row");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText("Maya R. (you)");
    await expect(rows.nth(2)).toContainText("Leo T.");
    await expectAccessible(page);
    await fits(page);

    await page.getByRole("button", { name: "Remove Leo T." }).click();
    await page.getByRole("button", { name: "Remove from group" }).click();
    await expect(page.getByText("Leo T. was removed. The invite code changed too.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove Leo T." })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /^Members/ })).toBeFocused();
    await expect(rows).toHaveCount(2);

    await theirs.reload();
    await expect(theirs.getByRole("heading", { name: "That page doesn't exist" })).toBeVisible();
    await theirs.goto(`/leaderboard?group=${id}`);
    await expect(theirs.getByText("isn't available to you")).toBeVisible();
    await expect(theirs.getByRole("option", { name: "Period 3 APUSH" })).toHaveCount(0);

    await page.getByRole("button", { name: "Delete group" }).click();
    await expectAccessible(page);
    await page.getByRole("dialog").getByRole("button", { name: "Delete group" }).click();
    await expect(page).toHaveURL(/\/groups$/);
    await expect(page.getByText("You're not in any groups yet.")).toBeVisible();

    const text = (await Promise.all(received.map((read) => read()))).join("\n");
    expect(text).toContain("Maya R.");
    for (const secret of [student.id, friend.id, student.email, friend.email])
      expect(text.includes(secret)).toBe(false);
    expect(text).not.toMatch(/@bcp\.org/);
  } finally {
    await context.close();
    await removeUser(friend);
  }
});

test("the leaderboard keeps its choices in the address, and hiding takes effect right away", async ({
  page,
  student,
  browser,
  baseURL,
}) => {
  await admin.from("profiles").update({ nickname: "Maya R." }).eq("id", student.id);
  // Unique, because every test shares this leaderboard.
  const shyName = `Shy ${crypto.randomUUID().slice(0, 8)}`;
  const shy = await makeUser("shy", { nickname: shyName });
  const context = await browser.newContext({ baseURL });
  try {
    await award(shy.id, 500);
    await award(shy.id, 500);
    await award(shy.id, 500);
    await award(student.id, 10);
    const { data: group } = await admin.rpc("create_group", { p_user: student.id, p_name: "Lab partners" });
    const { data } = await admin.rpc("get_group", { p_user: student.id, p_group: group.id });
    await admin.rpc("join_group", { p_user: shy.id, p_code: data.code });

    await page.goto("/leaderboard");
    await expect(page.getByText("Resets Monday.")).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "Maya R. (you)" })).toHaveCount(1);
    await expectAccessible(page);
    await fits(page);

    await page.getByLabel("Show").selectOption({ label: "Lab partners" });
    await expect(page).toHaveURL(`/leaderboard?group=${group.id}`);
    await expect(page.getByRole("row")).toHaveCount(3);
    await page.getByRole("link", { name: "All time" }).click();
    await expect(page).toHaveURL(`/leaderboard?group=${group.id}&period=all`);
    await page.reload();
    await expect(page.getByLabel("Show")).toHaveValue(`group:${group.id}`);
    await expect(page.getByRole("link", { name: "All time" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("row").nth(1)).toContainText(shyName);
    await page.goBack();
    await expect(page.getByRole("link", { name: "This week" })).toHaveAttribute("aria-current", "page");

    const theirs = await context.newPage();
    await signInAs(theirs, shy);
    await theirs.goto("/settings");
    await theirs.getByLabel(/Show me on leaderboards/).uncheck();
    await theirs.getByRole("button", { name: "Save profile" }).click();
    await expect(theirs.getByText("Saved.")).toBeVisible();
    for (const query of [`group=${group.id}&period=all`, `group=${group.id}`]) {
      await page.goto(`/leaderboard?${query}`);
      await expect(page.getByRole("row")).toHaveCount(2);
    }
    await theirs.goto("/leaderboard");
    await expect(theirs.getByText("You're hidden, so you don't appear here.")).toBeVisible();
    await expect(theirs.getByRole("link", { name: "Change this in Settings" })).toBeVisible();
    await expect(theirs.getByRole("main").getByText(shyName)).toHaveCount(0);
    await expectAccessible(theirs);
  } finally {
    await context.close();
    await removeUser(shy);
  }
});

test("a new student is on the leaderboard as unranked until they earn XP", async ({ page, student }) => {
  const name = `New ${crypto.randomUUID().slice(0, 8)}`;
  const viewer = await makeUser("viewer");
  const setup = await makeUser("setup", { onboarded_at: null });
  await admin.from("profiles").update({ nickname: name }).eq("id", student.id);
  await admin.from("enrollments").insert({ user_id: student.id, course_id: "sample-course" });
  const place = async (who: string, scope: string, id: string | null) => {
    const args = { p_user: who, p_period: "week", p_scope: scope, p_scope_id: id, p_limit: 100 };
    const { data } = await admin.rpc("get_leaderboard", args);
    return data as { rank: number | null; nickname: string; xp: number; is_me: boolean }[];
  };
  try {
    const rows = await place(viewer.id, "everyone", null);
    expect(rows.find((r) => r.nickname === name)).toEqual({
      rank: null,
      nickname: name,
      xp: 0,
      is_me: false,
    });
    const firstUnranked = rows.findIndex((r) => r.rank === null);
    expect(rows.slice(firstUnranked).every((r) => r.rank === null)).toBe(true);
    // Only students taking a course are on its board, and no one is on any board before they finish setup.
    const course = await place(viewer.id, "course", "sample-course");
    expect(course.map((r) => r.nickname)).toContain(name);
    expect(course.some((r) => r.is_me)).toBe(false);
    expect((await place(setup.id, "everyone", null)).some((r) => r.is_me)).toBe(false);

    await page.goto("/leaderboard");
    const mine = page.getByRole("row").filter({ hasText: `${name} (you)` });
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText("Unranked");
    await expectAccessible(page);
    await fits(page);

    await award(student.id, 10);
    expect((await place(student.id, "everyone", null)).find((r) => r.is_me)?.rank).toBeGreaterThan(0);
  } finally {
    await removeUser(viewer);
    await removeUser(setup);
  }
});

test("a student can create five groups a day", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  for (let i = 1; i <= 5; i++) {
    await page.goto("/groups");
    await page.getByLabel("Group name").fill(`Group ${i}`);
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `Group ${i}` })).toBeVisible();
  }
  await page.goto("/groups");
  await page.getByLabel("Group name").fill("Group 6");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText("You've reached today's limit for this. Try again tomorrow.")).toBeVisible();
});
