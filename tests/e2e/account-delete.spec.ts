import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  expectRefused,
  findUser,
  PASSWORD,
  passwordField,
  readSession,
  signUp,
  spend,
  tabTo,
  test,
} from "../support/account";
import { admin, expect, expectAccessible } from "../support/e2e";

const opener = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Delete my account" }).first();
const dialog = (page: Page) => page.getByRole("dialog", { name: "Delete your account?" });
const confirm = (page: Page) => dialog(page).getByRole("button", { name: "Delete my account" });
const typed = (page: Page) => dialog(page).getByLabel("Type DELETE to confirm");
const password = (page: Page) => passwordField(page, "Your password");

test("deleting asks first, and only DELETE works", async ({ page, student }) => {
  await page.goto("/settings");
  await tabTo(page, "Delete my account");
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText(
    "This erases your sign-in account, nickname, courses, progress, XP, study time, group memberships, votes, " +
      "reports, feedback, and class requests. It can't be undone.",
  );
  await expect(dialog(page).getByRole("link", { name: "A few other things stay" })).toHaveAttribute(
    "href",
    "/privacy#deleting",
  );
  await expectAccessible(page);

  // The keyboard stays inside, and Escape closes it.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const outside = await page.evaluate(
      () => document.activeElement !== document.body && !document.activeElement?.closest("dialog"),
    );
    expect(outside).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await confirm(page).click();
  expect(await typed(page).evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await typed(page).fill("DELETE");
  await confirm(page).click();
  expect(await password(page).evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await password(page).fill(student.password);
  for (const wrong of ["delete", "DELETE me"]) {
    await typed(page).fill(wrong);
    await confirm(page).click();
    await expectRefused(typed(page), "Type DELETE to confirm.");
  }
  await expect(confirm(page)).toHaveCSS("opacity", "1"); // It fades while it's working.
  await expectAccessible(page);
  await page.getByRole("button", { name: "Close" }).click();
  await opener(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("alert")).toHaveCount(0);
  expect((await admin.from("profiles").select("id").eq("id", student.id).single()).error).toBeNull();
});

test("deleting needs the right password, and only so many guesses", async ({ page, student }) => {
  await page.goto("/settings");
  await opener(page).click();
  await typed(page).fill("DELETE");
  await password(page).fill("not-their-password-9");
  await confirm(page).click();
  await expectRefused(password(page), "That isn't your password.");
  await expect(typed(page)).toHaveValue("DELETE");
  await expectAccessible(page);

  // The same limit as changing a password. Once it's used up, even the right one waits.
  await spend("changePassword", student.id, 5, 600);
  await password(page).fill(student.password);
  await confirm(page).click();
  await expectRefused(password(page), "Too many tries. Wait 10 minutes and try again.");

  // The account is still here, and still signed in.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  expect((await admin.from("profiles").select("id").eq("id", student.id).single()).error).toBeNull();
});

test("deleting erases everything, stops other tabs, and the same email starts fresh", async ({
  page,
  visitor,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  // What the heartbeat route looks for when an account disappears in the middle of a save.
  const gone = { p_user: randomUUID(), p_course: "c", p_unit: "c.u1", p_place: "learn", p_active: true };
  expect((await admin.rpc("heartbeat", gone)).error?.code).toBe("23503");
  await signUp(page, visitor.email, { nickname: "Going Away" });
  await expect(page).toHaveURL(/:\d+\/$/);
  const id = (await findUser(visitor.email))!.id;
  await admin.from("enrollments").insert({ user_id: id, course_id: "sample-course" });

  // One row in every table that holds a student's data.
  const course_id = "sample-course";
  const unit_id = "sample-course.u1";
  const topic_id = "sample-course.u1.test";
  const at = new Date().toISOString();
  const add = async (table: string, row: Record<string, unknown>) => {
    const { data, error } = await admin
      .from(table)
      .insert({ user_id: id, ...row })
      .select();
    expect(error, table).toBeNull();
    return data![0] as { id: number };
  };
  await add("topic_reviewed", { topic_id, reviewed_at: at });
  await add("topic_mastery", { topic_id, unit_id, course_id, level: "familiar", updated_at: at });
  const session = await add("activity_sessions", {
    kind: "topic_quiz",
    ref: topic_id,
    item_ids: [],
    expires_at: at,
  });
  await add("attempts", { session_id: session.id, question_id: "q", topic_id, correct: true });
  await add("mistakes", { question_id: "q", unit_id, course_id, added_at: at });
  await add("card_state", { card_id: "c", unit_id, course_id, due: at });
  await add("stars", { kind: "card", item_id: "c", unit_id, course_id });
  await add("xp_events", { amount: 10, reason: "test" });
  await add("study_time", { unit_id, course_id, day: at.slice(0, 10), seconds: 60 });
  await add("daily_activity", { day: at.slice(0, 10), xp: 10, activities: 1 });
  await add("feedback", { message: "account test" });
  const asked = await admin.rpc("request_class", {
    p_user: id,
    p_name: "Account Test",
    p_key: `account test ${id}`,
    p_note: "",
  });
  expect(asked.data).toEqual({});
  await add("reports", { target_id: "q", kind: "typo", message: "account test" });
  const group = await admin
    .from("groups")
    .insert({ name: "Account test", owner_id: id, invite_code: `T${id.slice(0, 7)}` })
    .select()
    .single();
  expect(group.error).toBeNull();
  await add("group_members", { group_id: group.data.id });
  const tables = [
    ...[
      "enrollments",
      "topic_reviewed",
      "topic_mastery",
      "activity_sessions",
      "attempts",
      "mistakes",
      "card_state",
      "stars",
    ],
    ...[
      "xp_events",
      "study_time",
      "daily_activity",
      "feedback",
      "class_request_votes",
      "reports",
      "group_members",
      "comments",
    ],
  ];
  const rows = async () =>
    Object.fromEntries(
      await Promise.all(
        tables.map(
          async (t) => [t, (await admin.from(t).select("user_id").eq("user_id", id)).data!.length] as const,
        ),
      ),
    );

  // A second tab here, and a second device.
  const tab = await page.context().newPage();
  await tab.goto("/settings");
  const device = await browser.newContext({ baseURL });
  const comment = await add("comments", {
    course_id,
    unit_id: "account-test.u1",
    kind: "tip",
    body: "account test",
  });
  try {
    expect(await rows()).toEqual(Object.fromEntries(tables.map((t) => [t, 1])));
    await device.addCookies(await page.context().cookies());
    const phone = await device.newPage();
    await phone.goto("/settings");
    await expect(phone.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();

    await page.goto("/settings");
    await opener(page).click();
    await typed(page).fill("DELETE");
    await password(page).fill(PASSWORD);
    // No error may show, even for a moment, while it's working.
    await dialog(page).evaluate((el) => {
      const note = () =>
        el.querySelector("[role=alert]")?.textContent && (document.documentElement.dataset.sawError = "yes");
      new MutationObserver(note).observe(el, { childList: true, subtree: true, characterData: true });
    });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/:\d+\/$/);
    await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    expect(await readSession(page.context())).toBeNull();
    await expect(page).toHaveTitle("Bellcurve");
    await expect(page.locator("html")).not.toHaveAttribute("data-saw-error");
    await expectAccessible(page);

    expect(await rows()).toEqual(Object.fromEntries(tables.map((t) => [t, 0])));
    expect((await admin.from("profiles").select("id").eq("id", id)).data).toEqual([]);
    expect((await admin.from("groups").select("id").eq("id", group.data.id)).data).toEqual([]);
    const classes = await admin.from("class_requests").select("id").eq("name_key", `account test ${id}`);
    expect(classes.data).toEqual([]);
    expect(await findUser(visitor.email)).toBeUndefined();
    // Comments stay, with nobody's name on them.
    const left = await admin.from("comments").select("user_id, body").eq("id", comment.id).single();
    expect(left.data).toEqual({ user_id: null, body: "account test" });

    // The open tab has no cookies left. The other device still holds a token that hasn't run out.
    for (const open of [tab, phone]) {
      await open.getByRole("textbox", { name: "Nickname" }).fill("Ghost");
      await open.getByRole("button", { name: "Save profile" }).click();
      await expect(open.getByText("You're signed out. Refresh the page and sign in again.")).toBeVisible();
      for (const path of ["/settings", "/courses", "/c/sample-course", "/onboarding"]) {
        await open.goto(path);
        await expect(open, path).toHaveURL(/\/sign-in(\?|$)/);
        await expect(open.getByText("Going Away")).toHaveCount(0);
      }
      expect((await open.request.get("/api/export")).status()).toBe(401);
    }
  } finally {
    await admin.from("comments").delete().eq("id", comment.id);
    await device.close();
  }

  await page.setExtraHTTPHeaders({ "x-real-ip": visitor.ip });
  await signUp(page, visitor.email, { nickname: "Back Again" });
  await expect(page).toHaveURL(/:\d+\/$/);
  const again = (await findUser(visitor.email))!;
  expect(again.id).not.toBe(id);
  expect((await admin.from("enrollments").select("*").eq("user_id", again.id)).data).toEqual([]);
});
