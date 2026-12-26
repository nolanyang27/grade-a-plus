import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { parse } from "yaml";
import { pacificToday, shortDate } from "../../lib/format";
import { admin, expect, expectAccessible, test } from "../support/e2e";
import type { TestUser } from "../support/local";
import sample from "../support/sample";

const COURSE = "sample-course";
const UNIT = `${COURSE}.u1`;
const day = (offset: number) => pacificToday(new Date(Date.now() + offset * 86_400_000));

async function insert(table: string, rows: object | object[]) {
  const { error } = await admin.from(table).insert(rows as never);
  if (error) throw error;
}
const enroll = (user: TestUser, testDate: string | null = null) =>
  insert("enrollments", { user_id: user.id, course_id: COURSE, test_date: testDate });
const place = { unit_id: UNIT, course_id: COURSE };

/** Flashcards due, mistakes to fix, a test in 5 days, and a last place. */
async function busyStudent(user: TestUser) {
  await enroll(user, day(5));
  await insert(
    "card_state",
    ["salt-spring", "spring-council", "osk-river", "toll-war"].map((t) => ({
      user_id: user.id,
      card_id: `${UNIT}.term.${t}`,
      due: new Date(Date.now() - 3600_000).toISOString(),
      ...place,
    })),
  );
  await insert(
    "mistakes",
    [1, 2, 3].map((n) => ({ user_id: user.id, question_id: `${UNIT}.q000${n}`, ...place })),
  );
  await insert("topic_mastery", [
    { user_id: user.id, topic_id: `${UNIT}.1-1-salt-towns`, level: "proficient", ...place },
    { user_id: user.id, topic_id: `${UNIT}.1-2-river-compact`, level: "familiar", ...place },
    { user_id: user.id, topic_id: `${UNIT}.1-3-lantern-strike`, level: "familiar", ...place },
    { user_id: user.id, topic_id: `${UNIT}.1-4-union-of-veldra`, level: "familiar", ...place },
  ]);
  await insert("study_time", {
    user_id: user.id,
    day: day(0),
    seconds: 1500,
    last_beat_at: new Date().toISOString(),
    ...place,
  });
  await insert("xp_events", { user_id: user.id, amount: 60, reason: "topic_quiz", course_id: COURSE });
  await insert("daily_activity", { user_id: user.id, day: day(0), activities: 1 });
  const last = { course: COURSE, unit: UNIT, tab: "practice" };
  const { error } = await admin.from("profiles").update({ last_place: last }).eq("id", user.id);
  if (error) throw error;
}
const today = (page: Page) => page.getByRole("region", { name: "Today" });
const answers = new Map(sample.units.flatMap((u) => u.questions).map((q) => [q.id, q.answer!]));

/** Starts the quiz on screen, gets everything right, and returns the questions it dealt. */
async function finishQuiz(page: Page) {
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/session=/);
  const session = new URL(page.url()).searchParams.get("session")!;
  const { data } = await admin.from("activity_sessions").select("*").eq("id", session).single();
  const { item_ids: ids, choice_orders: orders } = data as {
    item_ids: string[];
    choice_orders: Record<string, string>;
  };
  for (const [i, id] of ids.entries()) {
    await expect(page.getByText(`${i + 1} of ${ids.length}`)).toBeVisible();
    await page.keyboard.press(String(orders[id]!.indexOf(answers.get(id)!) + 1));
    await page.keyboard.press("Enter");
    await expect(page.getByText(/^Correct/)).toBeVisible();
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("heading", { name: `${ids.length} of ${ids.length}` })).toBeVisible();
  return ids;
}

test.describe("home", () => {
  test("a new student sees how to start", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /^Good (morning|afternoon|evening), student\.$/,
    );
    await expect(page).toHaveTitle("Dashboard · Bellcurve");
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await expect(page.getByRole("link", { name: "See courses" })).toHaveAttribute("href", "/courses");
    await expect(page.getByRole("link", { name: "Continue", exact: true })).toHaveCount(0);
    await expectAccessible(page);
  });

  test("a new student with a course gets the first topic, and it checks itself off", async ({
    page,
    student,
  }) => {
    await enroll(student);
    await page.goto("/");
    await today(page)
      .getByRole("link", { name: /Learn 1\.1/ })
      .click();
    await expect(page).toHaveURL(`/c/${COURSE}/u1/learn/1-1-salt-towns`);
    await page.getByRole("button", { name: "Mark as reviewed" }).click();
    await expect(page.getByRole("button", { name: "Reviewed", exact: true })).toBeEnabled();
    await expect
      .poll(
        async () => (await admin.from("topic_reviewed").select("topic_id").eq("user_id", student.id)).data,
      )
      .toHaveLength(1);
    await page.goto("/");
    await expect(today(page).getByRole("link", { name: /^Done Learn 1\.1/ })).toBeVisible();
    await expect(today(page)).toContainText("That's everything for today.");
  });

  test("every Today and Continue link opens the right page", async ({ page, student }) => {
    await busyStudent(student);
    const links: [RegExp, string][] = [
      [/^Review 4 flashcards/, "/review?start=cards"],
      [/^Fix 3 questions from your mistakes/, "/review?start=mistakes"],
      [
        /^Practice 1\.2 The River Compact You're at Learning\. Test in 5 days\./,
        `/c/${COURSE}/u1/practice?topic=1-2-river-compact`,
      ],
    ];
    await page.goto("/");
    await expect(today(page).getByRole("listitem")).toHaveCount(3);
    await expectAccessible(page);
    for (const [name, url] of links) {
      await page.goto("/");
      await today(page).getByRole("link", { name }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.getByText("That page doesn't exist")).toHaveCount(0);
    }
    await page.goto("/");
    await expect(page.getByText("Sample · Unit 1 · Practice")).toBeVisible();
    await page.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(`/c/${COURSE}/u1/practice`);
  });

  test("flashcards, mistakes, and practice can each be finished, and stay checked off", async ({
    page,
    student,
  }) => {
    await busyStudent(student);
    // 7 mistakes in the bank. Today's number has to be what Review deals, not what's in the bank.
    await insert(
      "mistakes",
      [4, 5, 6, 7].map((n) => ({ user_id: student.id, question_id: `${UNIT}.q000${n}`, ...place })),
    );

    await page.goto("/");
    await today(page)
      .getByRole("link", { name: /^Review 4 flashcards/ })
      .click();
    await page.getByRole("button", { name: "Start" }).click();
    for (let i = 1; i <= 4; i++) {
      await expect(page.getByText(`${i} of 4`)).toBeVisible();
      await page.keyboard.press("Space");
      await page.keyboard.press("3");
    }
    await expect
      .poll(
        async () =>
          (await admin.from("card_state").select("card_id").eq("user_id", student.id).eq("reps", 1)).data,
      )
      .toHaveLength(4);
    await page.goto("/");
    await expect(today(page).getByRole("link", { name: /^Done Review 4 flashcards/ })).toBeVisible();

    await today(page)
      .getByRole("link", { name: /^Fix 5 questions from your mistakes/ })
      .click();
    await expect(page).toHaveURL("/review?start=mistakes");
    await expect(page.getByText("5 questions", { exact: true })).toBeVisible();
    expect(await finishQuiz(page)).toHaveLength(5);
    await page.goto("/");
    await expect(today(page).getByRole("link", { name: /^Done Fix questions/ })).toBeVisible();

    await today(page)
      .getByRole("link", { name: /^Practice 1\.2/ })
      .click();
    await expect(page.getByRole("heading", { name: "Quiz: The River Compact" })).toBeVisible();
    await finishQuiz(page);
    await page.goto("/");
    await expect(today(page).getByRole("link", { name: /^Done Practice 1\.2/ })).toBeVisible();
    await expect(today(page).getByRole("link", { name: /^Done / })).toHaveCount(3);
    await expect(today(page)).toContainText("That's everything for today.");
    await expectAccessible(page);
  });

  test("shows this week's numbers, and the rank appears with the first XP", async ({ page, student }) => {
    await page.goto("/");
    const week = page.getByRole("region", { name: "This week" });
    await expect(week).toContainText("XP0Rank–Streak0 daysTime studied0m");
    await busyStudent(student);
    await page.goto("/");
    await expect(week).toContainText(/XP60Rank#\d+Streak1 day1 day off leftTime studied25m/);
    const courses = page.getByRole("region", { name: "My courses" });
    await expect(courses).toContainText("Unit 1: Salt and union");
    await expect(courses).toContainText("13%");
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(width[0]).toBeLessThanOrEqual(width[1]!);
  });

  test("says why there's no rank, and when the last test was", async ({ page, student }) => {
    await busyStudent(student);
    await admin.from("profiles").update({ visible: false }).eq("id", student.id);
    await admin
      .from("enrollments")
      .update({ test_date: day(-3) })
      .eq("user_id", student.id);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "This week" })).toContainText("RankHidden in Settings");
    const courses = page.getByRole("region", { name: "My courses" });
    await expect(courses).toContainText(`Last test ${shortDate(day(-3))}`);
    await expectAccessible(page);
    await courses.getByRole("link", { name: "Set the next one" }).click();
    await expect(page).toHaveURL("/settings#courses");
  });

  test("Today, Continue, and My courses agree on the unit", async ({ page, student }) => {
    await busyStudent(student);
    // They studied unit 1, then only opened unit 2.
    const last = { course: COURSE, unit: `${COURSE}.u2`, tab: "community" };
    await admin.from("profiles").update({ last_place: last }).eq("id", student.id);
    // Far enough off that the plan is one topic a day.
    await admin
      .from("enrollments")
      .update({ test_date: day(14) })
      .eq("user_id", student.id);
    await page.goto("/");
    await expect(page.getByText("Sample · Unit 2 · Community")).toBeVisible();
    await expect(today(page).getByRole("link", { name: /^Practice 2\.1/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "My courses" })).toContainText("Unit 2:");
  });

  test("an announcement shows until it's dismissed", async ({ page, student }, info) => {
    // Only one announcement can be live at a time, and other tests share this database.
    const title = `Test note ${student.id.slice(0, 8)} ${info.project.name}`;
    const banner = page.getByRole("region", { name: "Announcement" }).filter({ hasText: title });
    try {
      await expect(async () => {
        await admin.from("announcements").insert({ title, body: "Two lines.\nOf text.", active: true });
        await page.goto("/");
        await expect(banner).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 20_000 });
      await expectAccessible(page);
      const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/"));
      await banner.getByRole("button", { name: "Dismiss announcement" }).click();
      await expect(banner).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await (await saved).finished();
      await page.reload();
      await expect(today(page)).toBeVisible();
      await expect(banner).toHaveCount(0);
    } finally {
      await admin.from("announcements").delete().eq("title", title);
    }
  });

  test("a course whose content is gone doesn't break the page", async ({ page, student }) => {
    await insert("enrollments", { user_id: student.id, course_id: "removed-course", test_date: day(3) });
    const last = { course: "removed-course", unit: "removed-course.u1", tab: "learn" };
    await admin.from("profiles").update({ last_place: last }).eq("id", student.id);
    await page.goto("/");
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await expect(today(page)).toContainText("Add a course to get started.");
    await today(page).getByRole("link", { name: "add a course" }).click();
    await expect(page).toHaveURL("/courses");
  });
});

test.describe("search", () => {
  const box = (page: Page) => page.getByRole("combobox", { name: "Search courses, topics, and terms" });
  async function openWithKeys(page: Page) {
    const loaded = page.waitForResponse((r) => r.url().endsWith(`/api/search/${COURSE}`));
    await page.keyboard.press("ControlOrMeta+k");
    await (await loaded).finished();
    await expect(box(page)).toBeFocused();
    await expect(page.getByRole("option", { name: /^Sample Course/ })).toBeVisible();
  }
  const selected = (page: Page) => page.locator('[role="option"][aria-selected="true"]');

  test("finds a topic, a term, and an event with the keyboard alone", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/settings");
    await openWithKeys(page);
    await expectAccessible(page);

    await page.keyboard.type("salt towns");
    await expect(selected(page)).toContainText("1.1");
    await expect(box(page)).toHaveAttribute(
      "aria-activedescendant",
      (await selected(page).getAttribute("id"))!,
    );
    await expectAccessible(page);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/c/${COURSE}/u1/learn/1-1-salt-towns`);
    await expect(box(page)).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+k");
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("molarity");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/c/${COURSE}/u2/learn/2-3-brine-balance#molarity`);
    const row = page.locator("#molarity");
    await expect(row).toBeInViewport();
    await expect(row).toBeFocused();
    await expect(row).toHaveAttribute("data-found", "on");
    await expect(row).toHaveAttribute("data-found", "off", { timeout: 4000 });
    await expect(row).toBeFocused();
    await expect(row).toHaveCSS("outline-style", "solid");
    await expect(row).toHaveCSS("outline-width", "2px");

    await page.keyboard.press("ControlOrMeta+k");
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("lantern");
    const event = page
      .getByRole("group", { name: "Events" })
      .getByRole("option", { name: /^Lantern Strike/ });
    for (let i = 0; i < 12 && (await event.getAttribute("aria-selected")) !== "true"; i++)
      await page.keyboard.press("ArrowDown");
    await expect(event).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/c/${COURSE}/u1/learn/1-3-lantern-strike#lantern-strike`);
    await expect(page.locator("#lantern-strike")).toBeInViewport();
  });

  test("works with the network off after the first open, and never asks the server while typing", async ({
    page,
    context,
    student,
  }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/settings");
    await openWithKeys(page);
    await page.keyboard.press("Escape");
    await expect(box(page)).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("oma teld");
    await expect(selected(page)).toContainText("Oma Teld");
    await expect(page.getByRole("group", { name: "People" })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("zzzz");
    await expect(page.getByText("Nothing matches")).toBeVisible();
    await expect(page.getByText("Some courses didn't load")).toHaveCount(0);
    expect(requests).toEqual([]);
  });

  test("the button opens it, and Escape puts focus back", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    const scripts: string[] = [];
    page.on("request", (r) => r.resourceType() === "script" && scripts.push(r.url()));
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    const before = scripts.length;
    const button = page.getByRole("button", { name: "Search", exact: true });
    await button.click();
    await expect(box(page)).toBeFocused();
    expect(scripts.length).toBeGreaterThan(before);
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
  });

  test("a tapped result gets the ring too", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/settings");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await box(page).fill("molarity");
    await page.getByRole("option", { name: /^Molarity/ }).click();
    const row = page.locator("#molarity");
    await expect(row).toBeFocused();
    await expect(row).toHaveCSS("outline-style", "solid");
  });

  test("shows every result from the keyboard, and announces the real total", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    // A word that no real course has, so the count stays 12.
    const terms = Array.from({ length: 12 }, (_, i) => ({
      id: `zebu${i}`,
      type: "term",
      title: `Zebu ${i}`,
      context: "Sample · Unit 1",
      href: "/about",
    }));
    await page.route(`**/api/search/${COURSE}`, (r) => r.fulfill({ json: terms }));
    await page.goto("/settings");
    await page.keyboard.press("ControlOrMeta+k");
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("zebu");
    const options = page.getByRole("dialog").getByRole("option");
    await expect(options).toHaveCount(6);
    await expect(page.getByRole("dialog").getByRole("status")).toContainText("12 results");
    await page.keyboard.press("ArrowUp");
    await expect(selected(page)).toHaveText("Show all 12");
    await expectAccessible(page);
    await page.keyboard.press("Enter");
    await expect(options).toHaveCount(12);
    await expect(selected(page)).toContainText("Zebu 5");
    await expect(box(page)).toBeFocused();
    await expect(selected(page)).toBeInViewport();
  });

  test("a course that loads late doesn't move the highlight", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    const doc = (title: string, type = "term") => ({ id: title, type, title, context: "", href: "/about" });
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/api/search/**", async (r) => {
      if (r.request().url().endsWith(`/${COURSE}`))
        return r.fulfill({ json: ["Zebu calf", "Zebu cow", "Zebu herd"].map((t) => doc(t)) });
      await held;
      // The closest match, so it lands above the highlighted row.
      return r.fulfill({ json: [doc("Zebu", "topic")] });
    });
    await page.goto("/settings");
    await page.keyboard.press("ControlOrMeta+k");
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("zeb");
    await expect(page.getByText("Loading courses…")).toBeVisible();
    // The results come in with the next letter, since one course is still on its way.
    await expect(async () => {
      await box(page).fill("zeb");
      await box(page).fill("zebu");
      await expect(page.getByRole("dialog").getByRole("option")).toHaveCount(3, { timeout: 500 });
    }).toPass();
    await page.keyboard.press("ArrowDown");
    const row = (await selected(page).textContent())!;
    release();
    await expect(page.getByText("Loading courses…")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Topics" })).toBeVisible();
    await expect(selected(page)).toHaveText(row);

    // Typing starts over at the top.
    await page.keyboard.type(" ");
    await expect(selected(page)).toHaveText("Zebu");
  });

  test("pressing the shortcut twice while it loads leaves it closed", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/_next/static/**", async (r) => (await held, r.continue()));
    const chunk = page.waitForRequest((r) => r.resourceType() === "script");
    await page.keyboard.press("ControlOrMeta+k");
    await chunk;
    await page.keyboard.press("ControlOrMeta+k");
    release();
    await page.waitForLoadState("networkidle");
    await expect(page.locator('dialog[aria-label="Search"]')).toHaveCount(1);
    await expect(box(page)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(box(page)).toBeFocused();
  });

  test("says so when a course didn't load, and tries again", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.route("**/api/search/**", (r) => r.abort());
    await page.goto("/settings");
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByText("Some courses didn't load")).toBeVisible();
    await page.unroute("**/api/search/**");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("option", { name: /^Sample Course/ })).toBeVisible();
    await expect(page.getByText("Some courses didn't load")).toHaveCount(0);
  });

  test("with reduced motion, the highlight doesn't animate", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/settings");
    await openWithKeys(page);
    await page.keyboard.type("molarity");
    await page.keyboard.press("Enter");
    const row = page.locator('#molarity[data-found="on"]');
    await expect(row).toBeVisible();
    expect(await row.evaluate((e) => getComputedStyle(e).transitionProperty)).toBe("none");
  });

  test("the index holds no questions or answers", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    await page.goto("/settings");
    const response = await page.request.get(`/api/search/${COURSE}`);
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body).toContain("Oma Teld");
    expect(body).not.toContain("ZQX-ANSWER-CANARY");
    for (const unit of ["u1", "u2"])
      for (const file of ["questions", "frq"])
        for (const q of parse(
          readFileSync(`content/_fixtures/${COURSE}/units/${unit}/${file}.yaml`, "utf8"),
        ) as { prompt: string; explanation?: string; choices?: { explanation: string }[] }[]) {
          expect(q.prompt).toBeTruthy();
          for (const secret of [q.prompt, q.explanation, ...(q.choices ?? []).map((c) => c.explanation)])
            if (secret) expect(body).not.toContain(secret);
        }
    expect((await page.request.get("/api/search/nope")).status()).toBe(404);
    expect((await page.request.get("/api/search/__proto__")).status()).toBe(404);
  });

  test("signed-out visitors can't read the index", async ({ page }) => {
    const response = await page.request.get(`/api/search/${COURSE}`, { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(await response.text()).not.toContain("Oma Teld");
  });
});
