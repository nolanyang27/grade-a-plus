import { randomBytes } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { makeUser, removeUser, type TestUser } from "../support/local";
import { admin, expect, expectAccessible, signInAs, test as base } from "../support/e2e";

const COURSE = "sample-course";
const UNIT = `${COURSE}.u1`;
const TOPIC = `${UNIT}.1-2-river-compact`;
const URL = `/c/${COURSE}/u1/community`;
/** A random word the language filter can't object to: no vowels, and none of the letters in common short forms. */
const tag = () => Array.from(randomBytes(8), (b) => "bdghjlmnqrtvwxyz"[b % 16]).join("");

type Make = (name: string, profile?: Record<string, unknown>) => Promise<TestUser>;
/** `make` adds another student for this test. Everything anyone here posted is removed afterwards. */
const test = base.extend<{ make: Make }>({
  make: async ({ student }, run) => {
    const made: TestUser[] = [];
    await run(async (name, profile) => {
      const user = await makeUser(name, profile);
      made.push(user);
      return user;
    });
    const ids = [student, ...made].map((u) => u.id);
    await admin.from("comments").delete().in("user_id", ids);
    await admin.from("reports").delete().in("user_id", ids);
    for (const user of made) await removeUser(user);
  },
});

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
async function seed(user: TestUser, body: string, extra: Record<string, unknown> = {}): Promise<number> {
  const row = { user_id: user.id, course_id: COURSE, unit_id: UNIT, kind: "tip", body, created_at: ago(60) };
  const { data, error } = await admin
    .from("comments")
    .insert({ ...row, ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}
const bodies = async (user: TestUser) =>
  (await admin.from("comments").select("body").eq("user_id", user.id)).data!.map((r) => r.body);
const comment = (page: Page, text: string) => page.getByRole("article").filter({ hasText: text });
const composer = (page: Page) => page.getByLabel("Write a post");
async function post(page: Page, text: string) {
  await composer(page).fill(text);
  await page.getByRole("button", { name: "Post", exact: true }).click();
}
/** Changes what the browser sends, to prove the server checks for itself. */
const tamper = (page: Page, from: string, to: string) =>
  page.route(
    (url) => url.pathname === URL,
    (route) => {
      const data = route.request().method() === "POST" ? route.request().postData() : null;
      return data?.includes(from) ? route.continue({ postData: data.replace(from, to) }) : route.fallback();
    },
  );
const drafts = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage).flatMap((k) => (k.startsWith("draft:") ? [sessionStorage[k]] : [])),
  );
const alert = (page: Page, text: string | RegExp) =>
  expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();
/** Moves this student's comments back in time, past the 20-second and 10-minute limits. */
const wait = (user: TestUser, seconds: number) =>
  admin
    .from("comments")
    .update({ created_at: ago(seconds) })
    .eq("user_id", user.id);
async function choose(page: Page, text: string, item: string) {
  await comment(page, text)
    .getByLabel(/^More for this/)
    .click();
  await comment(page, text).getByRole("button", { name: item, exact: true }).click();
}

test("text only: HTML shows as the characters that were typed", async ({ page, student, make }) => {
  expect(make).toBeTruthy();
  const word = tag();
  const text = `${word} <b>bold</b> <img src=x onerror=alert(1)>\nsecond line`;
  let dialogs = 0;
  page.on("dialog", (d) => (dialogs++, d.dismiss()));
  await page.goto(URL);
  await post(page, text);
  const mine = comment(page, word);
  await expect(mine.getByText("<b>bold</b> <img src=x onerror=alert(1)>")).toBeVisible();
  await page.reload();
  await expect(mine.getByText("<b>bold</b> <img src=x onerror=alert(1)>")).toBeVisible();
  expect(await mine.locator("b, img").count()).toBe(0);
  expect(dialogs).toBe(0);
  expect(await bodies(student)).toEqual([text]);
});

test("links, contact info, and profanity are refused on a new comment, a reply, and an edit", async ({
  page,
  student,
  make,
}) => {
  const other = await make("other");
  const theirs = `Their tip ${tag()}`;
  const mine = `My tip ${tag()}`;
  await seed(other, theirs);
  await seed(student, mine);
  await page.goto(URL);
  const LINKS = /Links and contact info aren't allowed/;
  for (const [text, reason] of [
    ["see example.com", LINKS],
    ["I'm at 408-555-1234", LINKS],
    ["it's @maya_r27", LINKS],
    // Encoded for the same reason as lib/community/words.ts.
    [atob("dGhpcyBpcyBzaDF0"), /language isn't allowed/],
    ["go kill yourself", "That could really hurt someone. Take it out and try again."],
  ] as const) {
    await post(page, text);
    await alert(page, reason);
    await expect(composer(page)).toHaveValue(text);
  }
  const thread = page.getByRole("listitem").filter({ has: comment(page, theirs) });
  await thread.getByRole("button", { name: "Reply" }).click();
  await thread.getByRole("textbox").fill("text me at 555-1234");
  await thread.getByRole("button", { name: "Post reply" }).click();
  await expect(thread.getByRole("alert")).toContainText("contact info");
  await choose(page, mine, "Edit");
  const editing = page.getByLabel("Edit your comment");
  for (const [text, reason] of [
    ["discord.gg/abc", "contact info"],
    [atob("ZiB1IGMgaw=="), "language"],
  ] as const) {
    await editing.fill(text);
    await page.getByRole("button", { name: "Save" }).click();
    // The reply above still shows its own error.
    await expect(page.locator("form").filter({ has: editing }).getByRole("alert")).toContainText(reason);
  }
  expect(await bodies(student)).toEqual([mine]);
});

test("20 seconds between posts, and the same text is refused for 10 minutes", async ({
  page,
  student,
  make,
}) => {
  expect(make).toBeTruthy();
  const text = `Tolls closed the river ${tag()}`;
  await page.goto(URL);
  await post(page, text);
  await expect(comment(page, text)).toBeVisible();
  await expect(composer(page)).toHaveValue("");
  await post(page, "A second thought right away");
  await alert(page, "Wait 20 seconds");
  await wait(student, 30);
  await post(page, text.toUpperCase());
  await alert(page, "You just posted that");
  await wait(student, 11 * 60);
  await post(page, text);
  await expect(comment(page, text)).toHaveCount(2);
});

test("10 posts and 20 replies a day", async ({ page, student, make }) => {
  const other = await make("other");
  const theirs = `A thread ${tag()}`;
  const parent = await seed(other, theirs);
  for (let i = 0; i < 10; i++) await seed(student, `Comment ${i}`);
  await page.goto(URL);
  await post(page, "Number eleven");
  await alert(page, "10 posts today");
  const reply = (body: string) =>
    admin.rpc("create_comment", {
      p_user: student.id,
      p_course: COURSE,
      p_unit: UNIT,
      p_topic: null,
      p_parent: parent,
      p_kind: "general",
      p_body: body,
    });
  expect((await reply("Replies have their own limit")).data).toHaveProperty("id");
  for (let i = 0; i < 19; i++) await seed(student, `Reply ${i}`, { parent_id: parent, kind: "general" });
  await wait(student, 60);
  expect((await reply("Number twenty-one")).data).toEqual({ error: "daily_limit" });
});

test("500 characters, checked on the server too", async ({ page, student, make }) => {
  expect(make).toBeTruthy();
  await page.goto(URL);
  // Past the limit, nothing is cut and nothing is sent.
  await post(page, "é".repeat(512));
  await expect(page.getByText("512/500")).toBeVisible();
  await alert(page, "Keep it to 500 characters");
  await expect(composer(page)).toHaveValue("é".repeat(512));
  expect(await bodies(student)).toEqual([]);

  await composer(page).fill("é".repeat(500));
  await expect(page.getByText("500/500")).toBeVisible();
  await expect(page.getByText("Keep it to 500 characters")).toHaveCount(0);
  await tamper(page, "é".repeat(500), "é".repeat(501));
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await alert(page, "Keep it to 500 characters");
  expect(await bodies(student)).toEqual([]);
});

test("a muted student can't post, reply, or edit", async ({ page, student, make }) => {
  const other = await make("other");
  const theirs = `Their question ${tag()}`;
  const mine = `My answer ${tag()}`;
  await seed(other, theirs);
  await seed(student, mine);
  // Muted while the page is already open, so only the server can stop it.
  await page.goto(URL);
  await admin
    .from("profiles")
    .update({ muted_until: ago(-7 * 86400) })
    .eq("id", student.id);
  await post(page, "One more thing");
  await alert(page, /You can't post until/);
  const thread = page.getByRole("listitem").filter({ has: comment(page, theirs) });
  await thread.getByRole("button", { name: "Reply" }).click();
  await thread.getByRole("textbox").fill("A reply");
  await thread.getByRole("button", { name: "Post reply" }).click();
  await expect(thread.getByRole("alert")).toContainText("You can't post until");
  await choose(page, mine, "Edit");
  await page.getByLabel("Edit your comment").fill("Changed");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page
      .getByRole("article")
      .filter({ has: page.getByLabel("Edit your comment") })
      .getByRole("alert"),
  ).toContainText("You can't post until");
  expect(await bodies(student)).toEqual([mine]);
  await page.reload();
  await expect(page.getByText(/You can't post until/)).toBeVisible();
  await expect(composer(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reply" })).toHaveCount(0);
});

test("three different reporters hide a comment, and one student counts once", async ({
  page,
  student,
  make,
}) => {
  const [author, second, third] = [await make("author"), await make("second"), await make("third")];
  const text = `Something mean ${tag()}`;
  const id = await seed(author, text);
  await page.goto(URL);
  for (let i = 0; i < 2; i++) {
    await choose(page, text, "Report");
    const dialog = page.getByRole("dialog", { name: "Report this comment" });
    await dialog.getByLabel("Mean or harassing").check();
    if (i === 0) await expectAccessible(page);
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog).toBeHidden();
    await expect(comment(page, text).getByLabel(/^More for this/)).toBeFocused();
  }
  const reports = await admin.from("comment_reports").select("user_id").eq("comment_id", id);
  expect(reports.data).toEqual([{ user_id: student.id }]);
  const report = (user: TestUser) =>
    admin.rpc("report_comment", { p_user: user.id, p_comment: id, p_reason: "spam", p_note: "" });
  await report(second);
  await page.reload();
  await expect(comment(page, text)).toBeVisible();
  await report(third);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Discussion" })).toBeVisible();
  await expect(comment(page, text)).toHaveCount(0);
  expect((await report(author)).data).toEqual({ error: "not_found" });
});

test("editing works for 15 minutes and shows that it happened", async ({ page, student, make }) => {
  expect(make).toBeTruthy();
  const first = `First version ${tag()}`;
  const second = `Second version ${tag()}`;
  await seed(student, first);
  await page.goto(URL);
  await choose(page, first, "Edit");
  await expect(page.getByLabel("Edit your comment")).toBeFocused();
  await page.getByLabel("Edit your comment").fill(second);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(comment(page, second).getByText("edited", { exact: true })).toBeVisible();
  await expect(comment(page, second).getByLabel(/^More for this/)).toBeFocused();
  // Too late with the form already open
  await choose(page, second, "Edit");
  await wait(student, 16 * 60);
  await page.getByLabel("Edit your comment").fill("Third version");
  await page.getByRole("button", { name: "Save" }).click();
  await alert(page, "This comment can't be edited anymore.");
  await page.reload();
  await comment(page, second)
    .getByLabel(/^More for this/)
    .click();
  await expect(comment(page, second).getByRole("button", { name: "Delete" })).toBeVisible();
  await expect(comment(page, second).getByRole("button", { name: "Edit" })).toHaveCount(0);
});

test("deleting leaves a marker only when there are replies", async ({ page, student, make }) => {
  const other = await make("other");
  const alone = `No replies here ${tag()}`;
  const withReply = `This one has a reply ${tag()}`;
  const answer = `The reply stays ${tag()}`;
  const aloneId = await seed(student, alone);
  const parent = await seed(student, withReply);
  await seed(other, answer, { parent_id: parent, kind: "general" });
  await page.goto(URL);
  const remove = async (text: string) => {
    await choose(page, text, "Delete");
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(comment(page, text)).toHaveCount(0);
  };
  await remove(alone);
  await expect(page.getByRole("heading", { name: "Discussion" })).toBeFocused();
  expect((await admin.from("comments").select("id").eq("id", aloneId).eq("status", "visible")).data).toEqual(
    [],
  );
  await remove(withReply);
  await expect(page.locator(`#comment-${parent}`)).toHaveText("Deleted by author");
  await expect(comment(page, answer)).toBeVisible();
});

test("a possible mistake needs a topic, reaches the team, and shows what they decided", async ({
  page,
  student,
  make,
}) => {
  const boss = await make("boss", { role: "admin", nickname: "Boss" });
  const text = `The toll date looks off ${tag()}`;
  await page.goto(URL);
  await page.getByLabel("Type").selectOption("mistake");
  const topic = page.getByRole("combobox", { name: "Topic (required)" });
  await topic.evaluate((el) => el.removeAttribute("required"));
  await post(page, text);
  await alert(page, "Pick the topic");
  await topic.selectOption(TOPIC);
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const mine = comment(page, text);
  await expect(mine.getByText("Sent to the Bellcurve team for review")).toBeVisible();
  await expect(mine.getByRole("link", { name: /River/i })).toHaveAttribute(
    "href",
    /learn\/1-2-river-compact$/,
  );

  const row = await admin.from("comments").select("id, report_id").eq("user_id", student.id).single();
  const report = await admin
    .from("reports")
    .select("id, comment_id, target_id, status")
    .eq("user_id", student.id);
  expect(report.data).toEqual([
    { id: row.data!.report_id, comment_id: row.data!.id, target_id: TOPIC, status: "open" },
  ]);

  const reply = `Looking into it ${tag()}`;
  await admin.rpc("create_comment", {
    p_user: boss.id,
    p_course: COURSE,
    p_unit: UNIT,
    p_topic: null,
    p_parent: row.data!.id,
    p_kind: "general",
    p_body: reply,
  });
  await admin.rpc("admin_resolve_report", {
    p_admin: boss.id,
    p_report: row.data!.report_id,
    p_resolution: "fixed",
    p_note: "Changed to 1731.",
  });
  await page.reload();
  await expect(mine.getByText("Fixed: Changed to 1731.")).toBeVisible();
  await expect(page.getByText("Changed to 1731.")).toHaveCount(1);
  await expect(comment(page, reply).getByText("Bellcurve team")).toBeVisible();
  await expect(mine.getByText("Sent to the Bellcurve team for review")).toHaveCount(0);
});

test("replies, helpful votes, filters, and sorting", async ({ page, student, make }) => {
  const other = await make("other");
  const word = tag();
  const tip = await seed(other, `${word} tip`, { topic_id: TOPIC, created_at: ago(300) });
  await seed(other, `${word} question`, { kind: "question" });
  for (let i = 1; i <= 4; i++)
    await seed(other, `${word} reply ${i}`, { parent_id: tip, kind: "general", created_at: ago(200 - i) });
  await page.goto(URL);
  await expect(comment(page, `${word} reply 2`)).toBeVisible();
  await expect(comment(page, `${word} reply 3`)).toHaveCount(0);
  await page.getByRole("button", { name: "Show 2 more replies" }).first().click();
  await expect(comment(page, `${word} reply 4`)).toBeVisible();

  const helpful = comment(page, `${word} tip`).getByRole("button", { name: /^Helpful/ });
  await helpful.click();
  await expect(helpful).toHaveAttribute("aria-pressed", "true");
  await expect(helpful).toHaveText("Helpful (1)");
  await expect
    .poll(async () => (await admin.from("comment_votes").select("user_id").eq("comment_id", tip)).data)
    .toEqual([{ user_id: student.id }]);

  await page.getByRole("link", { name: "Top", exact: true }).click();
  await expect(page).toHaveURL(/sort=helpful/);
  const order = async () => {
    const all = await page.getByRole("article").allInnerTexts();
    return (
      all.findIndex((t) => t.includes(`${word} tip`)) < all.findIndex((t) => t.includes(`${word} question`))
    );
  };
  await expect.poll(order).toBe(true);
  await page.getByRole("link", { name: "Questions", exact: true }).click();
  await expect(comment(page, `${word} tip`)).toHaveCount(0);
  await expect(comment(page, `${word} question`)).toBeVisible();
  await page.getByRole("link", { name: "All", exact: true }).click();
  await expect(comment(page, `${word} tip`)).toBeVisible();
  const filter = page.getByRole("combobox", { name: "Filter by topic" });
  await filter.focus();
  await page.keyboard.type("1.2");
  await expect(filter).toHaveValue("1-2-river-compact");
  await expect(page).not.toHaveURL(/topic=/);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/topic=1-2-river-compact/);
  await expect(comment(page, `${word} question`)).toHaveCount(0);
  await expect(comment(page, `${word} tip`)).toBeVisible();

  const reply = `My reply ${tag()}`;
  const thread = page.getByRole("listitem").filter({ has: comment(page, `${word} tip`) });
  await thread.getByRole("button", { name: "Reply", exact: true }).click();
  await thread.getByRole("textbox").fill(reply);
  await thread.getByRole("button", { name: "Post reply" }).click();
  await expect(comment(page, reply)).toBeVisible();
  await expect(thread.getByRole("button", { name: "Reply", exact: true })).toBeFocused();
});

test("load more, and a link to one old comment", async ({ page, student, make }) => {
  const other = await make("other");
  const word = tag();
  const old = await seed(other, `${word} oldest`, { created_at: ago(40 * 86400) });
  let last = 0;
  for (let i = 1; i <= 4; i++)
    last = await seed(other, `${word} answer ${i}`, {
      parent_id: old,
      kind: "general",
      created_at: ago(39 * 86400),
    });
  for (let i = 0; i < 21; i++) await seed(student, `${word} filler ${i}`, { created_at: ago(86400 + i) });
  await page.goto(URL);
  await expect(comment(page, `${word} oldest`)).toHaveCount(0);
  await page.getByRole("link", { name: "Load more" }).click();
  await expect(comment(page, `${word} filler 20`)).toBeVisible();
  await page.goto("/");
  await page.goto(`${URL}#comment-${last}`);
  await expect(comment(page, `${word} answer 4`)).toBeInViewport();
});

test("past 500 comments, the page says older ones aren't shown", async ({ page, student, make }) => {
  expect(make).toBeTruthy();
  const row = {
    user_id: student.id,
    course_id: COURSE,
    unit_id: UNIT,
    kind: "tip",
    created_at: ago(90 * 86400),
  };
  const { error } = await admin
    .from("comments")
    .insert(Array.from({ length: 501 }, (_, i) => ({ ...row, body: `Old ${i}` })));
  expect(error).toBeNull();
  await page.goto(`${URL}?pages=25`);
  await expect(page.getByText("Older posts aren't shown.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Load more" })).toHaveCount(0);
});

const HARD = "I want to kill myself";
const PANEL = "It sounds like you might be going through something hard.";
const NOT_KEPT = "We didn't post this, and we didn't save it.";

test("a student who may be in danger sees where to get help, and nothing is kept", async ({
  page,
  student,
  make,
}) => {
  const other = await make("other");
  const theirs = `Their tip ${tag()}`;
  const mine = `My tip ${tag()}`;
  await seed(other, theirs);
  await seed(student, mine);
  await page.goto(URL);
  const sent: string[] = [];
  page.on("request", (r) => r.method() === "POST" && sent.push(r.postData() ?? ""));

  const check = async (place: Locator, text: string) => {
    const panel = place.getByRole("alert").filter({ hasText: PANEL });
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(NOT_KEPT);
    await expect(panel.getByRole("link", { name: "Call 988" })).toHaveAttribute("href", "tel:988");
    await expect(panel.getByRole("link", { name: "Text 988" })).toHaveAttribute("href", "sms:988");
    await expect(place.getByRole("textbox").first()).toHaveValue(text);
    await expect(page.getByText(/language isn't allowed/)).toHaveCount(0);
  };
  await post(page, HARD);
  await check(page.locator("form").filter({ has: composer(page) }), HARD);
  await expectAccessible(page);

  const thread = page.getByRole("listitem").filter({ has: comment(page, theirs) });
  await thread.getByRole("button", { name: "Reply" }).click();
  await thread.getByRole("textbox").fill(HARD);
  await thread.getByRole("button", { name: "Post reply" }).click();
  await check(thread, HARD);

  await choose(page, mine, "Edit");
  await page.getByLabel("Edit your comment").fill(HARD);
  await page.getByRole("button", { name: "Save" }).click();
  await check(page.locator("form").filter({ has: page.getByLabel("Edit your comment") }), HARD);

  expect(sent.filter((body) => body.includes("kill"))).toEqual([]);
  expect(await drafts(page)).toEqual([]);
  expect(await bodies(student)).toEqual([mine]);

  // Schoolwork about the same thing posts.
  await page.reload();
  const school = `Romeo kills himself in act 5 ${tag()}`;
  await post(page, school);
  await expect(comment(page, school)).toBeVisible();
});

test("the server gives the same answer if the browser's own check is skipped", async ({
  page,
  student,
  make,
}) => {
  expect(make).toBeTruthy();
  await page.goto(URL);
  await tamper(page, "PLACEHOLDER", HARD);
  await post(page, "PLACEHOLDER");
  await alert(page, PANEL);
  expect(await bodies(student)).toEqual([]);
});

test("a report about something serious is sent, then shows where to get help", async ({
  page,
  student,
  make,
}) => {
  const [author, second, third] = [await make("author"), await make("second"), await make("third")];
  const text = `Something mean ${tag()}`;
  const id = await seed(author, text);
  for (const user of [second, third])
    await admin.rpc("report_comment", { p_user: user.id, p_comment: id, p_reason: "mean", p_note: "" });
  await page.goto(URL);
  await choose(page, text, "Report");
  const dialog = page.getByRole("dialog", { name: "Report this comment" });
  await dialog.getByLabel("Mean or harassing").check();
  await dialog.getByLabel("Details (optional)").fill("This makes me want to die");
  await dialog.getByRole("button", { name: "Send report" }).click();
  // This is the third report, which hides the comment. The panel stays until the student is done with it.
  await expect(dialog.getByText(PANEL)).toBeVisible();
  await expect(dialog.getByText(NOT_KEPT)).toHaveCount(0);
  await expectAccessible(page);
  const saved = await admin
    .from("comment_reports")
    .select("note")
    .eq("comment_id", id)
    .eq("user_id", student.id);
  expect(saved.data).toEqual([{ note: "This makes me want to die" }]);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(comment(page, text)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Discussion" })).toBeFocused();
});

test("a draft survives a refresh and an expired session, and is gone once posted", async ({
  page,
  student,
  make,
}) => {
  const other = await make("other");
  const theirs = `Their tip ${tag()}`;
  await seed(other, theirs);
  const text = `Half a thought ${tag()}`;
  const reply = `Half a reply ${tag()}`;
  const thread = page.getByRole("listitem").filter({ has: comment(page, theirs) });
  await page.goto(URL);
  await composer(page).fill(text);
  await page.getByLabel("Type").selectOption("tip");
  await thread.getByRole("button", { name: "Reply", exact: true }).click();
  await thread.getByRole("textbox").fill(reply);

  await page.context().clearCookies();
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await alert(page, "You're signed out");
  await page.reload();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await signInAs(page, student);
  await page.goto(URL);
  await expect(composer(page)).toHaveValue(text);
  await expect(page.getByLabel("Type")).toHaveValue("tip");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(comment(page, text)).toBeVisible();
  await expect(composer(page)).toBeFocused();

  await wait(student, 30);
  await thread.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(thread.getByRole("textbox")).toHaveValue(reply);
  await thread.getByRole("button", { name: "Post reply" }).click();
  await expect(thread.getByRole("textbox")).toHaveCount(0);
  await expect(comment(page, reply)).toBeVisible();
  expect(await drafts(page)).toEqual([]);
  await page.reload();
  await expect(composer(page)).toHaveValue("");
});

test("comments in a unit that isn't live can't be changed", async ({ page, student, make }) => {
  const other = await make("other");
  const theirs = `Their tip ${tag()}`;
  const mine = `My tip ${tag()}`;
  const ids = [await seed(other, theirs), await seed(student, mine)];
  /** Opens the page with the unit live, then takes it down before the student acts. */
  const act = async (steps: () => Promise<void>) => {
    await admin.from("comments").update({ unit_id: UNIT }).in("id", ids);
    await page.goto(URL);
    await expect(comment(page, mine)).toBeVisible();
    await admin
      .from("comments")
      .update({ unit_id: `${COURSE}.u99` })
      .in("id", ids);
    await steps();
    await expect(page.locator(`#comment-${ids[1]}`)).toHaveCount(0);
  };
  await act(() =>
    comment(page, theirs)
      .getByRole("button", { name: /^Helpful/ })
      .click(),
  );
  await act(async () => {
    await choose(page, mine, "Edit");
    await page.getByLabel("Edit your comment").fill("Changed");
    await page.getByRole("button", { name: "Save" }).click();
  });
  await act(async () => {
    await choose(page, mine, "Delete");
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  });
  await act(async () => {
    await choose(page, theirs, "Report");
    await page.getByRole("dialog").getByLabel("Spam").check();
    await page.getByRole("button", { name: "Send report" }).click();
  });
  const after = await admin.from("comments").select("body, status").in("id", ids).order("id");
  expect(after.data).toEqual([
    { body: theirs, status: "visible" },
    { body: mine, status: "visible" },
  ]);
  expect((await admin.from("comment_votes").select("user_id").in("comment_id", ids)).data).toEqual([]);
  expect((await admin.from("comment_reports").select("user_id").in("comment_id", ids)).data).toEqual([]);
});

test("who's studying: hidden students aren't listed, and your own row always is", async ({
  page,
  student,
  make,
}) => {
  const word = tag();
  await admin
    .from("profiles")
    .update({ nickname: `Me ${word}` })
    .eq("id", student.id);
  const ghost = await make("ghost", { nickname: `Ghost ${word}`, visible: false });
  const top = await make("top", { nickname: `Top ${word}` });
  const day = new Date().toISOString().slice(0, 10);
  const rows = [
    { user_id: ghost.id, seconds: 9_000_000 },
    { user_id: top.id, seconds: 8_000_000 },
    { user_id: student.id, seconds: 120 },
  ];
  const mids = await Promise.all(
    Array.from({ length: 25 }, (_, i) => make("mid", { nickname: `Mid${i} ${word}` })),
  );
  for (const [i, mid] of mids.entries()) rows.push({ user_id: mid.id, seconds: 7_000_000 - i });
  const saved = await admin
    .from("study_time")
    .insert(rows.map((r) => ({ ...r, unit_id: UNIT, course_id: COURSE, day, last_beat_at: ago(3600) })));
  expect(saved.error).toBeNull();

  await page.goto(URL);
  const list = page.getByRole("region", { name: "Who's studying this unit" });
  await expect(list.getByText(`Top ${word}`)).toBeVisible();
  await expect(list.getByText("2222h 13m").first()).toBeVisible();
  const me = list.getByRole("listitem").filter({ hasText: `Me ${word} (you)` });
  await expect(me).toContainText("2m");
  await expect(me).toContainText("of 4 Proficient");
  await expect(me).toContainText("1h ago");
  // The top 25, then me.
  await expect(list.getByRole("listitem")).toHaveCount(26);
  await expect(list.getByRole("listitem").last()).toContainText(`Me ${word} (you)`);
  await expect(list.getByText(`Mid4 ${word}`)).toBeVisible();
  await expect(page.getByText("Ghost")).toHaveCount(0);

  // Hidden from the list, but their comments still carry their nickname.
  const text = `From a hidden student ${word}`;
  await seed(ghost, text);
  await page.reload();
  await expect(comment(page, text)).toContainText(`Ghost ${word}`);
  await expect(list.getByText("Ghost")).toHaveCount(0);

  // Your own row comes back even when the limit cuts it off.
  const cut = await admin.rpc("get_unit_studiers", {
    p_user: student.id,
    p_unit: UNIT,
    p_sort: "time",
    p_limit: 1,
  });
  expect(cut.data).toHaveLength(2);
  expect(cut.data[1]).toMatchObject({ is_me: true, nickname: `Me ${word}` });
});

test("nothing the browser receives holds an email or a user id, and the page is accessible", async ({
  page,
  student,
  make,
}) => {
  const other = await make("other", { nickname: "Quiet Reader" });
  const text = `Is the compact on the test ${tag()}`;
  const parent = await seed(other, text, { kind: "question", topic_id: TOPIC });
  await seed(other, "Asking again", { parent_id: parent, kind: "general" });
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  const received: Promise<string>[] = [];
  page.on("response", (r) => {
    if (["document", "fetch", "xhr"].includes(r.request().resourceType()))
      received.push(
        r
          .body()
          .then((b) => JSON.stringify(r.headers()).replace(/"set-cookie":"[^"]*"/, "") + b.toString())
          .catch(() => ""),
      );
  });
  await page.goto(URL);
  await expectAccessible(page);
  await comment(page, text)
    .getByRole("button", { name: /^Helpful/ })
    .click();
  await expect(comment(page, text).getByRole("button", { name: "Helpful (1)" })).toBeVisible();
  const mine = `My own question ${tag()}`;
  await post(page, mine);
  await expect(comment(page, mine)).toBeVisible();
  await comment(page, mine)
    .getByLabel(/^More for this/)
    .click();
  await expectAccessible(page);
  const all = (await Promise.all(received)).join("\n");
  expect(all).toContain(text);
  expect(all).toContain(mine);
  for (const user of [student, other]) {
    expect(all).not.toContain(user.id);
    expect(all).not.toContain(user.email);
  }
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  expect(problems).toEqual([]);
});

test("signed-out visitors can't open it", async ({ page }) => {
  await page.goto(URL);
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("keyboard: open the menu, close it with Escape, and cancel a reply", async ({ page, student, make }) => {
  expect(student.id).toBeTruthy();
  const other = await make("other");
  const text = `Keyboard check ${tag()}`;
  await seed(other, text);
  await page.goto(URL);
  const menu = comment(page, text).getByLabel(/^More for this/);
  await menu.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(comment(page, text).getByRole("button", { name: "Report" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  const reply = comment(page, text).getByRole("button", { name: "Reply", exact: true });
  await reply.focus();
  await page.keyboard.press("Enter");
  await expect(comment(page, text).getByRole("textbox")).toBeFocused();
  await comment(page, text).getByRole("button", { name: "Cancel" }).click();
  await expect(reply).toBeFocused();
});

test("a post needs no type or topic, and shows up even when the list is sorted or filtered", async ({
  page,
  student,
  make,
}) => {
  const other = await make("other");
  await seed(other, `A question ${tag()}`, { kind: "question" });
  const text = `Just saying ${tag()}`;
  await page.goto(`${URL}?sort=helpful&show=question`);
  // The box comes first: nothing but the page's own links sits between the heading and it.
  await expect(composer(page)).toBeInViewport();
  await post(page, text);
  await expect(comment(page, text)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${URL}$`));
  await expect(composer(page)).toBeFocused();
  await expect(comment(page, text)).toHaveAccessibleName(/^Post from/);
  await expect(comment(page, text).getByText("General", { exact: true })).toHaveCount(0);
  const saved = await admin.from("comments").select("kind, topic_id").eq("user_id", student.id);
  expect(saved.data).toEqual([{ kind: "general", topic_id: null }]);
});
