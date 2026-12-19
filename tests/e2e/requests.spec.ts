// Asking for a class, reporting a problem, and what admins see. `pnpm test:rls` covers the limits in full.
import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { DAY_LIMIT } from "@/lib/messages";
import { admin, expect, expectAccessible, signInAs, test } from "../support/e2e";
import { makeUser, removeUser, type TestUser } from "../support/local";

const tag = () => randomBytes(4).toString("hex");
const name = (page: Page) => page.getByLabel("Class name");
const ask = (page: Page) => page.getByRole("button", { name: "Ask for this class" });
const request = async (page: Page, text: string) => {
  await name(page).fill(text);
  await ask(page).click();
};
const mine = (page: Page, text: string) =>
  page.getByRole("region", { name: "Don't see your class?" }).getByRole("listitem").filter({ hasText: text });
/** Stands in for waiting out the 20 seconds. */
const wait = (table: string, user: TestUser) =>
  admin
    .from(table)
    .update({ created_at: new Date(Date.now() - 21_000).toISOString() })
    .eq("user_id", user.id);
const dialog = (page: Page) => page.getByRole("dialog", { name: "Report a problem" });
const HARD = "I want to kill myself";
const PANEL = "It sounds like you might be going through something hard.";

async function fits(page: Page) {
  await expectAccessible(page);
  const [wide, room] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(wide).toBeLessThanOrEqual(room!);
}

test("ask for a class, with one vote each and nothing about who else asked", async ({ page, student }) => {
  const word = tag();
  const other = await makeUser("other", { nickname: `Asker ${word}` });
  try {
    const first = { p_user: other.id, p_name: `A.P. Latin ${word}`, p_key: `ap latin ${word}` };
    expect((await admin.rpc("request_class", { ...first, p_note: "From the other student" })).data).toEqual(
      {},
    );
    await page.goto("/courses");
    await page.getByLabel("Anything we should know? (optional)").fill("Poetry comes first");
    await request(page, `ap LATIN ${word}`);
    await expect(page.getByText("Thanks. We got your request.")).toBeVisible();
    await expect(name(page)).toHaveValue("");
    await expect(name(page)).toBeFocused();
    await expect(mine(page, `ap LATIN ${word}`)).toContainText("Sent");
    expect(await page.content()).not.toContain(`Asker ${word}`);
    expect(await page.content()).not.toContain(`A.P. Latin ${word}`);

    const rows = await admin
      .from("class_requests")
      .select("class_request_votes(user_id, note)")
      .eq("name_key", `ap latin ${word}`);
    expect(rows.data).toHaveLength(1);
    expect(rows.data![0]!.class_request_votes).toHaveLength(2);

    await request(page, `AP Latin, ${word}`);
    await expect(name(page)).toHaveAccessibleDescription("You already asked for that class.");
    await expect(name(page)).toBeFocused();
    await request(page, `Greek ${word}`);
    await expect(name(page)).toHaveAccessibleDescription("Wait 20 seconds, then send it again.");
    await fits(page);
    for (const n of [2, 3]) {
      await wait("class_request_votes", student);
      await request(page, `Class ${n} ${word}`);
      await expect(mine(page, `Class ${n} ${word}`)).toBeVisible();
    }
    await wait("class_request_votes", student);
    await request(page, `Class 4 ${word}`);
    await expect(name(page)).toHaveAccessibleDescription(DAY_LIMIT);
  } finally {
    await removeUser(other);
  }
});

test("a class that's here already, and a message that needs an answer, aren't sent", async ({
  page,
  student,
}) => {
  await page.goto("/courses");
  const title = (await page.getByRole("main").getByRole("heading", { level: 2 }).first().innerText()).trim();
  await request(page, title.toUpperCase());
  await expect(name(page)).toHaveAccessibleDescription(`${title} is already on this page.`);
  await request(page, "123");
  await expect(name(page)).toHaveAccessibleDescription("Write the name of the class first.");

  const sent: string[] = [];
  page.on("request", (r) => r.method() === "POST" && sent.push(r.postData() ?? ""));
  await page.getByLabel("Anything we should know? (optional)").fill(HARD);
  await request(page, "AP Psychology");
  await expect(page.getByRole("alert").filter({ hasText: PANEL })).toBeVisible();
  await fits(page);
  expect(sent.filter((body) => body.includes("kill"))).toEqual([]);
  expect((await admin.from("class_request_votes").select("name").eq("user_id", student.id)).data).toEqual([]);
});

test("report a problem from the account menu, by keyboard, with the page it's about", async ({
  page,
  student,
}) => {
  await page.goto("/c/sample-course/u1/practice?start=test");
  const menu = page.locator("header summary");
  await menu.focus();
  await page.keyboard.press("Enter");
  const item = page.getByRole("banner").getByRole("button", { name: "Report a problem" });
  await expect(item).toBeVisible();
  while (!(await item.evaluate((el) => el === document.activeElement))) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const box = dialog(page).getByLabel("What's wrong?");
  await expect(box).toBeVisible();
  await box.fill("The button does nothing");
  await fits(page);
  // Closing by accident doesn't lose it.
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await item.click();
  await expect(box).toHaveValue("The button does nothing");
  await dialog(page).getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks. We'll take a look.")).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await expect(menu).toBeFocused();
  const saved = () => admin.from("feedback").select("message, page").eq("user_id", student.id).order("id");
  const first = { message: "The button does nothing", page: "/c/sample-course/u1/practice" };
  expect((await saved()).data).toEqual([first]);

  // The same link is at the bottom of every page.
  const link = page.getByRole("contentinfo").getByRole("button", { name: "Report a problem" });
  const send = async (text: string) => {
    await box.fill(text);
    await dialog(page).getByRole("button", { name: "Send report" }).click();
  };
  await link.click();
  await send("THE BUTTON does nothing");
  await expect(dialog(page).getByRole("alert")).toHaveText("You already sent that.");
  await expect(box).toBeFocused();
  await send("Another thing");
  await expect(dialog(page).getByRole("alert")).toHaveText("Wait 20 seconds, then send it again.");
  await wait("feedback", student);
  await send(HARD);
  await expect(dialog(page).getByText("Your report was sent.")).toBeVisible();
  await expect(dialog(page).getByText(PANEL)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(link).toBeFocused();
  expect((await saved()).data).toEqual([first, { message: HARD, page: first.page }]);
  await admin.from("feedback").delete().eq("user_id", student.id);
});

test("admins see the most wanted class and where a problem is, and the student sees the decision", async ({
  page,
  student,
  browser,
}) => {
  const word = tag();
  const boss = await makeUser("boss", { role: "admin" });
  const other = await makeUser("other");
  const [latin, greek] = [`Latin ${word}`, `Greek ${word}`];
  const vote = (user: TestUser, p_name: string, p_note = "") =>
    admin.rpc("request_class", { p_user: user.id, p_name, p_key: p_name.toLowerCase(), p_note });
  const context = await browser.newContext();
  try {
    await vote(other, greek);
    await wait("class_request_votes", other);
    await vote(other, latin, "<b>Vergil</b> first");
    await vote(student, latin);
    await admin.rpc("send_feedback", { p_user: student.id, p_message: `Broken ${word}`, p_page: "/review" });

    const desk = await context.newPage();
    await signInAs(desk, boss);
    await desk.goto("/admin/requests");
    const row = (text: string) => desk.getByRole("article", { name: text });
    await expect(row(latin)).toContainText("2 students");
    await expect(row(latin)).toContainText("<b>Vergil</b> first");
    const order = await desk.getByRole("article").allInnerTexts();
    expect(order.findIndex((t) => t.includes(latin))).toBeLessThan(order.findIndex((t) => t.includes(greek)));
    await fits(desk);
    await row(latin).getByRole("button", { name: "Planned" }).click();
    await expect(desk.getByText("Marked as planned.")).toBeVisible();
    await row(greek).getByRole("button", { name: "Decline" }).click();
    await expect(desk.getByText("Declined.", { exact: true })).toBeVisible();
    await desk.goto("/admin/log");
    await expect(desk.getByText("Marked a class as planned").first()).toBeVisible();
    await expect(desk.getByText("Turned down a class").first()).toBeVisible();
    await desk.goto("/admin/feedback");
    const report = desk.getByRole("listitem").filter({ hasText: `Broken ${word}` });
    await expect(report.getByRole("link", { name: "/review" })).toHaveAttribute("href", "/review");
    await fits(desk);

    await page.goto("/courses");
    await expect(mine(page, latin)).toContainText("Planned");
    await expect(page.getByText(greek)).toHaveCount(0);
  } finally {
    await context.close();
    await admin.from("feedback").delete().eq("user_id", student.id);
    await admin.from("moderation_log").delete().eq("admin_id", boss.id);
    await removeUser(boss);
    await removeUser(other);
  }
});

test("deleting an account takes its class requests and problem reports with it", async ({
  page,
  student,
}) => {
  const word = tag();
  await page.goto("/courses");
  await request(page, `Only mine ${word}`);
  await expect(mine(page, `Only mine ${word}`)).toBeVisible();
  await admin.rpc("send_feedback", { p_user: student.id, p_message: `Broken ${word}`, p_page: "/courses" });
  await page.goto("/settings");
  await page.getByRole("main").getByRole("button", { name: "Delete my account" }).first().click();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  const left = await Promise.all([
    admin.from("class_requests").select("id").eq("name_key", `only mine ${word}`),
    admin.from("class_request_votes").select("name").eq("name", `Only mine ${word}`),
    admin.from("feedback").select("id").eq("message", `Broken ${word}`),
  ]);
  expect(left.map((r) => r.data)).toEqual([[], [], []]);
});
