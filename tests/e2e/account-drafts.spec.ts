import type { Page } from "@playwright/test";
import { findUser, signInWithCode, test } from "../support/account";
import { admin, expect, signInAs } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";

// Many students share a computer at home or in the library. Nothing one of them typed may wait there for the next.
const COMMUNITY = "/c/sample-course/u1/community";
const composer = (page: Page) => page.getByLabel("Write a comment");
/** Everything this browser holds, in this tab and for every tab. */
const stored = (page: Page) =>
  page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));

/** Types half an answer and half a comment, and checks that a refresh would bring both back. */
async function typeDrafts(page: Page, id: string) {
  const { data, error } = await admin
    .from("activity_sessions")
    .insert({
      user_id: id,
      kind: "course_challenge",
      ref: "sample-course",
      item_ids: ["sample-course.u1.qf1"],
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    })
    .select("id")
    .single();
  expect(error).toBeNull();
  await page.goto(`/c/sample-course/challenge?session=${data!.id}`);
  await page.getByRole("textbox").fill("Half an answer");
  await page.goto(COMMUNITY);
  await composer(page).fill("Half a comment");
  await expect.poll(() => stored(page)).toMatch(/Half an answer.*Half a comment/);
}

for (const [name, place] of [
  ["Sign out", "banner"],
  ["Sign out (this device)", "main"],
  ["Sign out everywhere", "main"],
] as const)
  test(`"${name}" in the ${place} leaves nothing typed behind`, async ({ page, student }) => {
    const tab = await page.context().newPage();
    await tab.goto(COMMUNITY);
    await composer(tab).fill("In another tab");
    await typeDrafts(page, student.id);
    if (place === "main") await page.goto("/settings");
    else await page.getByLabel(/^Account menu/).click();
    await page.getByRole(place).getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    expect(await stored(page)).toBe("[{},{}]");
    await expect.poll(() => stored(tab)).not.toContain("In another tab");
  });

test("deleting the account leaves nothing typed behind", async ({ page, visitor }) => {
  const made = await admin.auth.admin.createUser({ email: visitor.email, email_confirm: true });
  const id = made.data.user!.id;
  await admin.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", id);
  await signInWithCode(page, visitor.email, "/settings");
  await expect(page).toHaveURL(/\/settings$/);
  await typeDrafts(page, id);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const confirm = page.getByLabel("Type DELETE to confirm");
  await confirm.fill("delete");
  await confirm.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Type DELETE to confirm.");
  expect(await stored(page), "kept while the account is still here").toContain("Half an answer");
  await confirm.fill("DELETE");
  await confirm.press("Enter");
  await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
  expect(await findUser(visitor.email)).toBeUndefined();
  expect(await stored(page)).toBe("[{},{}]");
});

test("after a session runs out, the next student never gets the last one's drafts", async ({
  page,
  student,
}) => {
  // Two students can pick the same nickname.
  const nickname = "Same Name";
  await admin.from("profiles").update({ nickname }).eq("id", student.id);
  const next = await makeUser("next", { nickname });
  try {
    await typeDrafts(page, student.id);
    expect(await stored(page), "no user id in the browser").not.toContain(student.id);
    await page.context().clearCookies();
    await signInAs(page, next);
    await page.goto(COMMUNITY);
    await expect(composer(page)).toBeVisible();
    await expect(composer(page)).toHaveValue("");
    await expect.poll(() => stored(page)).not.toContain("Half");
  } finally {
    await removeUser(next);
  }
});

test("after a session runs out, the same student's drafts are still there", async ({ page, student }) => {
  await typeDrafts(page, student.id);
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await page.goto(COMMUNITY);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.context().addCookies(cookies);
  await page.goto(COMMUNITY);
  await expect(composer(page)).toHaveValue("Half a comment");
  expect(await stored(page)).toContain("Half an answer");
});
