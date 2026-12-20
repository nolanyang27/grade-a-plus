import type { APIRequestContext, BrowserContext, Page, Request } from "@playwright/test";
import { admin, expect, expectAccessible, signInAs, test as base } from "../support/e2e";
import { makeUser, removeUser, type TestUser } from "../support/local";

const UNIT = "sample-course.u1";
const TOPIC = "sample-course.u1.1-1-salt-towns";
const PAGES = [
  "/admin",
  "/admin/requests",
  "/admin/feedback",
  "/admin/students",
  "/admin/announcements",
  "/admin/content",
  "/admin/log",
  "/admin/questions/sample-course.u1.q0001",
];
// The queue is oldest first, and other tests share this database. Old dates keep these items on the page.
const LONG_AGO = "2020-01-01T00:00:00Z";

type Case = { boss: TestUser; author: TestUser; nickname: string; mistake: number; reported: number };
const unique = () => Math.random().toString(36).slice(2, 8);
const must = <T>({ data, error }: { data: T; error: unknown }) => {
  if (error) throw error;
  return data as NonNullable<T>;
};

/** An admin whose browser is signed in, plus a student with one "Possible mistake" and one reported comment. */
const test = base.extend<{ scene: Case }>({
  scene: async ({ page }, run) => {
    const nickname = `Kid ${unique()}`;
    const [boss, author, reporter] = await Promise.all([
      makeUser("boss", { role: "admin" }),
      makeUser("author", { nickname }),
      makeUser("reporter"),
    ]);
    const created = must(
      await admin.rpc("create_comment", {
        p_user: author.id,
        p_course: "sample-course",
        p_unit: UNIT,
        p_topic: TOPIC,
        p_parent: null,
        p_kind: "mistake",
        p_body: `The date is off, ${nickname}`,
      }),
    ) as { id: number };
    const reported = must(
      await admin
        .from("comments")
        .insert({
          user_id: author.id,
          course_id: "sample-course",
          unit_id: UNIT,
          kind: "general",
          body: `<b>rude</b> words from ${nickname}`,
        })
        .select("id")
        .single(),
    ).id as number;
    await admin.from("reports").update({ created_at: LONG_AGO }).eq("comment_id", created.id);
    must(
      await admin
        .from("comment_reports")
        .insert({
          comment_id: reported,
          user_id: reporter.id,
          reason: "mean",
          note: "Not kind",
          created_at: LONG_AGO,
        })
        .select(),
    );
    must(
      await admin
        .from("xp_events")
        .insert({ user_id: author.id, amount: 120, reason: "test", course_id: "sample-course" })
        .select(),
    );
    must(
      await admin
        .from("feedback")
        .insert({ user_id: author.id, message: `Add Latin, says ${nickname}`, page: "/courses" })
        .select(),
    );
    const asked = { p_user: author.id, p_name: `Latin ${nickname}`, p_key: nickname, p_note: "Unit 3 first" };
    must(await admin.rpc("request_class", asked));
    await signInAs(page, boss);
    await run({ boss, author, nickname, mistake: created.id, reported });
    await admin.from("comments").delete().in("id", [created.id, reported]);
    await admin.from("reports").delete().eq("user_id", author.id);
    await admin.from("feedback").delete().eq("user_id", author.id);
    await admin.from("announcements").delete().eq("created_by", boss.id);
    await admin.from("moderation_log").delete().eq("admin_id", boss.id);
    await Promise.all([boss, author, reporter].map(removeUser));
  },
});

const logOf = async (boss: TestUser) =>
  must(await admin.from("moderation_log").select("action, target, note").eq("admin_id", boss.id).order("id"));
const item = (page: Page, text: string) => page.getByRole("article").filter({ hasText: text });
const isAction = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

async function findStudent(page: Page, nickname: string) {
  await page.goto("/admin/students");
  await page.getByLabel("Nickname").fill(nickname);
  await page.getByRole("button", { name: "Find student" }).click();
  await expect(page.getByRole("article", { name: nickname })).toBeVisible();
}

test("students get the same 404 as a page that doesn't exist, on every admin page", async ({
  page,
  scene,
  browser,
}) => {
  const context = await browser.newContext();
  const student = await context.newPage();
  await signInAs(student, scene.author);
  const missing = await student.goto("/nope");
  expect(missing!.status()).toBe(404);
  const title = await student.title();
  for (const path of PAGES) {
    expect((await page.goto(path))!.status(), `${path} works for an admin`).toBe(200);
    const response = await student.goto(path);
    expect(response!.status(), path).toBe(404);
    await expect(student.getByRole("heading", { name: "That page doesn't exist" }), path).toBeVisible();
    expect(await student.title(), path).toBe(title);
    // The same page asked for the way the app's own links ask for it. Next.js puts the 404 inside the data.
    const data = await context.request.get(path, { headers: { rsc: "1" } });
    expect(data.headers()["content-type"], path).toContain("text/x-component");
    const flight = await data.text();
    expect(flight, path).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    for (const body of [await response!.text(), flight])
      expect(body, path).not.toMatch(new RegExp(`${scene.nickname}|Moderation log|Correct answer`));
  }
  await context.close();
});

test("signed-out visitors are sent to sign-in from every admin page", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/sign-in\?next=%2Fadmin/);
  }
});

/** Clicks through the admin's page, but stops the request before it leaves, and returns it for replaying. */
async function capture(page: Page, trigger: () => Promise<void>) {
  await page.route("**/*", (route) => (isAction(route.request()) ? route.abort() : route.fallback()));
  const [request] = await Promise.all([page.waitForRequest(isAction), trigger()]);
  await page.unroute("**/*");
  const all = await request.allHeaders();
  const headers = Object.fromEntries(
    ["next-action", "content-type", "accept", "next-router-state-tree", "origin"].flatMap((h) =>
      all[h] ? [[h, all[h]]] : [],
    ),
  );
  const replay = (as: APIRequestContext) =>
    as.fetch(request.url(), { method: "POST", headers, data: request.postDataBuffer()!, maxRedirects: 0 });
  return replay;
}

test("a student who replays every admin action is refused, and each real one is logged once", async ({
  page,
  scene,
  browser,
}, info) => {
  test.skip(
    info.project.name === "phone",
    "One pass is enough, and the announcement is shared by the whole site.",
  );
  test.setTimeout(120_000);
  const { boss, author, nickname, mistake, reported } = scene;
  const context = await browser.newContext();
  await signInAs(await context.newPage(), author);
  const outside = await browser.newContext();

  const everything = async () =>
    JSON.stringify(
      await Promise.all([
        admin.from("profiles").select("nickname, muted_until, mute_note").eq("id", author.id),
        admin
          .from("comments")
          .select("id, status, resolution, body")
          .in("id", [mistake, reported])
          .order("id"),
        admin.from("comments").select("id").eq("parent_id", mistake),
        admin.from("reports").select("id, status").eq("user_id", author.id),
        admin.from("comment_reports").select("status").eq("comment_id", reported),
        admin.from("xp_events").select("id").eq("user_id", author.id),
        admin.from("feedback").select("status").eq("user_id", author.id),
        admin.from("class_requests").select("status").eq("name_key", nickname),
        admin.from("announcements").select("title, active").in("created_by", [boss.id, author.id]),
        admin.from("moderation_log").select("id").in("admin_id", [boss.id, author.id]).order("id"),
      ]).then((all) => all.map((r) => must<unknown>(r))),
    );
  const queue = async (text: string) => {
    await page.goto("/admin");
    return item(page, text);
  };
  const dialog = page.getByRole("dialog");
  const rude = `words from ${nickname}`;
  const steps: [string, string | null, () => Promise<() => Promise<void>>][] = [
    [
      "resolveReport",
      "report_fixed",
      async () => {
        await (
          await queue("The date is off")
        )
          .filter({ hasText: nickname })
          .getByRole("button", { name: "Fixed" })
          .click();
        await dialog.getByRole("textbox").fill("Fixed, thanks.");
        return () => dialog.getByRole("button", { name: "Mark as fixed" }).click();
      },
    ],
    [
      "dismiss",
      "dismiss",
      async () => {
        const button = (await queue(rude)).getByRole("button", { name: "Dismiss reports" });
        return () => button.click();
      },
    ],
    [
      "mute",
      "mute_7d",
      async () => {
        await findStudent(page, nickname);
        await page.getByRole("button", { name: "Mute", exact: true }).click();
        await dialog.getByRole("combobox").selectOption("7");
        await dialog.getByRole("textbox").fill("Rude comments");
        return () => dialog.getByRole("button", { name: "Mute", exact: true }).click();
      },
    ],
    [
      "unmute",
      "unmute",
      async () => {
        await findStudent(page, nickname);
        return () => page.getByRole("button", { name: "Unmute" }).click();
      },
    ],
    [
      "rename",
      "rename",
      async () => {
        await findStudent(page, nickname);
        await page.getByRole("button", { name: "Change nickname" }).click();
        await dialog.getByRole("textbox").fill(`${nickname}x`);
        return () => dialog.getByRole("button", { name: "Change nickname" }).click();
      },
    ],
    [
      "resetXp",
      "reset_xp",
      async () => {
        await findStudent(page, `${nickname}x`);
        await page.getByRole("button", { name: "Reset XP" }).click();
        await expect(dialog).toContainText("erases all 120 XP");
        await dialog.getByRole("textbox").fill("Used a script");
        return () => dialog.getByRole("button", { name: "Reset XP" }).click();
      },
    ],
    [
      "setTemporaryPassword",
      "reset_password",
      async () => {
        await findStudent(page, `${nickname}x`);
        await page.getByRole("button", { name: "Set a temporary password" }).click();
        return () => dialog.getByRole("button", { name: "Set a temporary password" }).click();
      },
    ],
    [
      "findStudents",
      null,
      async () => {
        await page.goto("/admin/students");
        await page.getByLabel("Nickname").fill(nickname);
        return () => page.getByRole("button", { name: "Find student" }).click();
      },
    ],
    [
      "readFeedback",
      "feedback_read",
      async () => {
        await page.goto("/admin/feedback");
        const row = page.getByRole("listitem").filter({ hasText: `Add Latin, says ${nickname}` });
        return () => row.getByRole("button", { name: "Mark as read" }).click();
      },
    ],
    [
      "setClassRequest",
      "class_planned",
      async () => {
        await page.goto("/admin/requests");
        const button = item(page, `Latin ${nickname}`).getByRole("button", { name: "Planned" });
        return () => button.click();
      },
    ],
    [
      "announce",
      "announcement_set",
      async () => {
        await page.goto("/admin/announcements");
        await page.getByRole("button", { name: /Write an announcement|Replace it/ }).click();
        await dialog.getByLabel("Title").fill(`Test ${nickname}`);
        await dialog.getByLabel("One line").fill("Just a test.");
        return () => dialog.getByRole("button", { name: "Post announcement" }).click();
      },
    ],
    [
      "clearAnnouncement",
      "announcement_clear",
      async () => {
        await page.goto("/admin/announcements");
        await expect(page.getByText(`Test ${nickname}`)).toBeVisible();
        await page.getByRole("button", { name: "Take it down" }).click();
        return () => dialog.getByRole("button", { name: "Take it down" }).click();
      },
    ],
  ];
  // Hide, unhide, and delete come last because the reports are gone by then.
  const reopen = async () => {
    await admin.from("comment_reports").update({ status: "open" }).eq("comment_id", reported);
    return queue(rude);
  };
  steps.push(
    [
      "hide",
      "hide",
      async () => {
        const button = (await reopen()).getByRole("button", { name: "Hide" });
        return () => button.click();
      },
    ],
    [
      "unhide",
      "unhide",
      async () => {
        const button = (await queue(rude)).getByRole("button", { name: "Unhide" });
        return () => button.click();
      },
    ],
    [
      "delete",
      "delete",
      async () => {
        await (await reopen()).getByRole("button", { name: "Delete" }).click();
        await expect(dialog).toContainText("can't be undone");
        return () => dialog.getByRole("button", { name: "Delete comment" }).click();
      },
    ],
  );

  for (const [name, logged, prepare] of steps) {
    await test.step(name, async () => {
      const replay = await capture(page, await prepare());
      const before = await everything();
      const refused = await replay(context.request);
      expect(refused.status(), `${name} as a student`).toBe(404);
      expect(await refused.text()).not.toContain(nickname);
      const away = await replay(outside.request);
      expect(away.status(), `${name} signed out`).toBe(404);
      expect(await away.text()).not.toContain(nickname);
      expect(await everything(), `${name} changed nothing`).toBe(before);

      const rowsBefore = await logOf(boss);
      const allowed = await replay(page.request);
      expect(allowed.status(), `${name} as an admin`).toBe(200);
      const text = await allowed.text();
      expect(text).not.toContain(author.id);
      expect(text).not.toContain(author.email);
      const rows = (await logOf(boss)).slice(rowsBefore.length);
      expect(
        rows.map((r) => r.action),
        name,
      ).toEqual(logged ? [logged] : []);
      if (logged) expect(await everything(), `${name} worked`).not.toBe(before);
      else expect(text).toContain(nickname);
    });
  }
  await context.close();
  await outside.close();
});

test("resolving a possible mistake posts the team's reply and labels the comment", async ({
  page,
  scene,
}) => {
  const { boss, nickname, mistake } = scene;
  await page.goto("/admin");
  const found = item(page, `The date is off, ${nickname}`);
  await expect(found.getByRole("link", { name: /1\.1 The salt towns/ })).toHaveAttribute(
    "href",
    /\/learn\/1-1-salt-towns$/,
  );
  await expect(found.getByRole("link", { name: "Open the comment" })).toHaveAttribute(
    "href",
    `/c/sample-course/u1/community#comment-${mistake}`,
  );
  await found.getByRole("button", { name: "Not a mistake" }).click();
  const dialog = page.getByRole("dialog");
  await expectAccessible(page);
  const reply = "The almanac gives 1710.\nSee <i>source 1</i>.";
  await dialog.getByRole("textbox").fill(reply);
  await dialog.getByRole("button", { name: "Mark as not a mistake" }).click();
  await expect(page.getByText("Marked as not a mistake.")).toBeVisible();
  await expect(found).toHaveCount(0);
  await expect(page.locator("#admin-title")).toBeFocused();

  const feed = must(
    await admin.rpc("get_comments", {
      p_user: scene.author.id,
      p_unit: UNIT,
      p_sort: "new",
      p_kind: "mistake",
      p_topic: TOPIC,
      p_offset: 0,
      p_limit: 50,
    }),
  ) as {
    id: number;
    resolution: string;
    resolutionNote: string;
    replies: { body: string; team: boolean }[];
  }[];
  const thread = feed.find((c) => c.id === mistake)!;
  expect(thread).toMatchObject({ resolution: "not_a_mistake", resolutionNote: reply });
  expect(thread.replies).toMatchObject([{ body: reply, team: true }]);
  expect(await logOf(boss)).toMatchObject([{ action: "report_not_a_mistake", note: reply }]);
});

test("a reported comment its author deletes keeps its text until an admin handles it", async ({
  page,
  scene,
}) => {
  const { boss, author, nickname, reported } = scene;
  const text = `<b>rude</b> words from ${nickname}`;
  must(await admin.rpc("delete_comment", { p_user: author.id, p_comment: reported }));
  await page.goto("/admin");
  const found = item(page, text);
  await expect(found).toContainText("Deleted by author");
  await expect(found).toContainText("Reported for: Mean or harassing (1)");
  await expect(found.getByRole("button")).toHaveText(["Mute author", "Mark as handled"]);
  await found.getByRole("button", { name: "Mark as handled" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Erase the text" }).click();
  await expect(found).toHaveCount(0);
  expect(await (await page.goto("/admin"))!.text()).not.toContain(`words from ${nickname}`);
  expect(must(await admin.from("comments").select("status, body").eq("id", reported).single())).toEqual({
    status: "deleted",
    body: "-",
  });
  expect(await logOf(boss)).toMatchObject([{ action: "dismiss", target: `comment:${reported}` }]);
});

test("a possible mistake whose comment is deleted can still be resolved, without a reply", async ({
  page,
  scene,
}) => {
  const { boss, nickname, mistake } = scene;
  must(await admin.from("comments").update({ status: "deleted", body: "-" }).eq("id", mistake).select());
  await page.goto("/admin");
  const found = item(page, `The date is off, ${nickname}`);
  await expect(found).toContainText("Deleted by author");
  await found.getByRole("button", { name: "Fixed" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).not.toContainText("posted");
  await dialog.getByRole("textbox").fill("Corrected the year.");
  await dialog.getByRole("button", { name: "Mark as fixed" }).click();
  await expect(found).toHaveCount(0);
  expect(must(await admin.from("comments").select("id").eq("parent_id", mistake))).toEqual([]);
  expect(await logOf(boss)).toMatchObject([{ action: "report_fixed", note: "Corrected the year." }]);
});

test("a founder can hide a comment in one tap, bring it back, and mute its author", async ({
  page,
  scene,
}) => {
  const { boss, author, nickname, reported } = scene;
  const status = async () =>
    must(await admin.from("comments").select("status").eq("id", reported).single()).status;
  await page.goto("/admin");
  // Markup in a comment shows as the characters the student typed.
  const found = item(page, `<b>rude</b> words from ${nickname}`);
  await expect(found).toContainText("Reported for: Mean or harassing (1)");
  await expect(found).toContainText("Not kind");
  await expect(found).toContainText("Hiding or deleting the comment closes these reports.");
  await found.getByRole("button", { name: "Hide" }).click();
  await expect(page.getByText("Hidden from students. The reports on it are closed.")).toBeVisible();
  await expect(page.getByRole("article", { name: `Hidden comment by ${nickname}` })).toBeVisible();
  expect(await status()).toBe("hidden");
  await found.getByRole("button", { name: "Unhide" }).click();
  await expect(found).toHaveCount(0);
  expect(await status()).toBe("visible");

  const post = async () =>
    must(
      await admin.rpc("create_comment", {
        p_user: author.id,
        p_course: "sample-course",
        p_unit: UNIT,
        p_topic: null,
        p_parent: null,
        p_kind: "tip",
        p_body: "Let me post",
      }),
    ) as { error?: string };
  const mutedFor = async () => {
    const until = must(
      await admin.from("profiles").select("muted_until").eq("id", author.id).single(),
    ).muted_until;
    return until === null || until === "infinity"
      ? until
      : Math.round((Date.parse(until) - Date.now()) / 3_600_000);
  };
  await findStudent(page, nickname);
  const card = page.getByRole("article", { name: nickname });
  const dialog = page.getByRole("dialog");
  for (const [choice, hours, said, shown] of [
    ["1 day", 24, "for 1 day.", /^Muted until /],
    ["7 days", 168, "for 7 days.", /^Muted until /],
    ["Permanently", "infinity", "until an admin unmutes them.", /^Muted permanently$/],
  ] as const) {
    await card.getByRole("button", { name: "Mute", exact: true }).click();
    await dialog.getByRole("combobox").selectOption(choice);
    await expect(dialog).toContainText(said);
    await dialog.getByRole("textbox").fill("Rude comments");
    await dialog.getByRole("button", { name: "Mute", exact: true }).click();
    await expect(card.getByText(shown)).toBeVisible();
    expect(await mutedFor(), choice).toBe(hours);
    expect((await post()).error, choice).toBe("muted");
    await card.getByRole("button", { name: "Unmute" }).click();
    await expect(card.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
    expect(await mutedFor(), `${choice}, undone`).toBeNull();
    expect((await post()).error, `${choice}, undone`).not.toBe("muted");
  }
  expect((await logOf(boss)).map((r) => r.action)).toEqual([
    "hide",
    "unhide",
    "mute_1d",
    "unmute",
    "mute_7d",
    "unmute",
    "mute_permanent",
    "unmute",
  ]);

  await page.goto("/admin/log");
  const entry = page
    .getByRole("listitem")
    .filter({ hasText: "Muted permanently" })
    .filter({ hasText: nickname });
  await expect(entry).toContainText("Rude comments");
  await expect(entry.locator("time")).toBeVisible();
});

test("a new nickname follows the same rules students have", async ({ page, scene }) => {
  await findStudent(page, scene.nickname);
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Change nickname" }).click();
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await expect(dialog).toContainText("2 to 24 characters.");
  for (const [bad, why] of [
    ["Grade A+ team", "Use letters, numbers"],
    ["admin", "That name is reserved"],
    ["shit", "Pick a different nickname"],
  ] as const) {
    await dialog.getByRole("textbox").fill(bad);
    await dialog.getByRole("button", { name: "Change nickname" }).click();
    await expect(dialog.getByRole("alert")).toContainText(why);
    await expect(dialog.getByRole("button", { name: "Change nickname" })).toBeFocused();
  }
  expect(await logOf(scene.boss)).toEqual([]);
});

test("every admin page is accessible, fits the screen, and shows no emails or ids", async ({
  page,
  scene,
}) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  for (const path of PAGES) {
    const html = await (await page.goto(path))!.text();
    for (const secret of [scene.author.id, scene.author.email]) expect(html, path).not.toContain(secret);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page);
    const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(content, path).toBeLessThanOrEqual(screen!);
  }
  await findStudent(page, scene.nickname);
  await expectAccessible(page);
  expect(problems).toEqual([]);
});

test("no script a student's browser loads contains admin code", async ({ page, scene, browser }) => {
  const watch = (context: BrowserContext) => {
    const scripts: Promise<string>[] = [];
    context.on("response", (r) => {
      if (r.request().resourceType() === "script") scripts.push(r.text().catch(() => ""));
    });
    return async () => (await Promise.all(scripts)).join("\n");
  };
  const adminWords = (code: string) =>
    ["admin-title", "Only admins see this", "findStudents", "resetXp"].filter((word) => code.includes(word));
  const context = await browser.newContext();
  const studentScripts = watch(context);
  const student = await context.newPage();
  await signInAs(student, scene.author);
  const unit = "/c/sample-course/u1";
  for (const path of [
    "/",
    "/courses",
    "/review",
    "/leaderboard",
    "/groups",
    "/settings",
    "/community-guidelines",
    "/c/sample-course",
    "/c/sample-course/challenge",
    `${unit}/learn`,
    `${unit}/learn/1-1-salt-towns`,
    `${unit}/practice`,
    `${unit}/practice/flashcards`,
    `${unit}/play`,
    `${unit}/community`,
    "/admin",
    "/admin/students",
  ])
    await student.goto(path, { waitUntil: "networkidle" });
  const seen = await studentScripts();
  expect(seen.length).toBeGreaterThan(100_000);
  expect(adminWords(seen)).toEqual([]);
  // The same check finds it for an admin, so it isn't passing by looking for the wrong words.
  const adminScripts = watch(page.context());
  await page.goto("/admin/students", { waitUntil: "networkidle" });
  expect(adminWords(await adminScripts())).toHaveLength(4);
  await context.close();
});

test("a typed note survives Escape and a tap outside the dialog", async ({ page, scene }) => {
  await page.goto("/admin");
  const found = item(page, `words from ${scene.nickname}`);
  const dialog = page.getByRole("dialog");
  await found.getByRole("button", { name: "Mute author" }).click();
  await expect(dialog.getByRole("textbox")).toHaveAccessibleName(
    "Why? The student can read this in their data download, so don't name anyone else.",
  );
  await dialog.getByRole("combobox").selectOption("7 days");
  await dialog.getByRole("textbox").fill("A long note");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await found.getByRole("button", { name: "Mute author" }).click();
  await expect(dialog.getByRole("textbox")).toHaveValue("A long note");
  await expect(dialog.getByRole("combobox")).toHaveValue("7");
  await expect(dialog).toContainText("for 7 days.");
  await page.mouse.click(4, 4);
  await expect(dialog).toBeHidden();
  await found.getByRole("button", { name: "Mute author" }).click();
  await expect(dialog.getByRole("textbox")).toHaveValue("A long note");
});

test("taking down an announcement asks first", async ({ page, scene }, info) => {
  test.skip(info.project.name === "phone", "The announcement is shared by the whole site.");
  await admin.rpc("admin_announce", {
    p_admin: scene.boss.id,
    p_title: `Test ${scene.nickname}`,
    p_body: "",
  });
  await page.goto("/admin/announcements");
  await page.getByRole("button", { name: "Take it down" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`Test ${scene.nickname}`);
  expect((await logOf(scene.boss)).map((r) => r.action)).toEqual(["announcement_set"]);
  await dialog.getByRole("button", { name: "Take it down" }).click();
  await expect(page.getByText("No announcement is up.")).toBeVisible();
  expect((await logOf(scene.boss)).map((r) => r.action)).toEqual(["announcement_set", "announcement_clear"]);
});

test("focus moves only when the action removed the row", async ({ page, scene }) => {
  const { nickname } = scene;
  const title = page.locator("#admin-title");
  await findStudent(page, nickname);
  const card = page.getByRole("article", { name: nickname });
  await card.getByRole("button", { name: "Mute", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Rude comments");
  await page.getByRole("dialog").getByRole("button", { name: "Mute", exact: true }).click();
  await expect(card.getByRole("button", { name: "Unmute" })).toBeFocused();
  // Dropping out of a later search isn't the action's doing.
  await page.getByRole("searchbox").fill("zzzzzz");
  await page.getByRole("button", { name: "Find student" }).click();
  await expect(card).toHaveCount(0);
  await expect(title).not.toBeFocused();
  await expect(page.getByRole("button", { name: "Find student" })).toBeFocused();

  await page.goto("/admin");
  // This row stays, because the mistake report is still open.
  const mistake = item(page, `The date is off, ${nickname}`);
  await mistake.getByRole("button", { name: "Hide" }).press("Enter");
  await expect(mistake.getByRole("button", { name: "Unhide" })).toBeFocused();
  await item(page, `words from ${nickname}`).getByRole("button", { name: "Hide" }).click();
  await expect(page.getByRole("article", { name: `Hidden comment by ${nickname}` })).toBeVisible();
  await expect(title).toBeFocused();
});

test("a page that's out of date can't repeat or undo what another admin did", async ({ page, scene }) => {
  const { boss, author, nickname, reported, mistake } = scene;
  const other = await makeUser("boss", { role: "admin" });
  const asOther = async (action: string) => {
    const { error } = await admin.rpc("admin_comment", {
      p_admin: other.id,
      p_comment: reported,
      p_action: action,
      p_note: null,
    });
    expect(error).toBeNull();
  };
  const reset = async () => {
    await admin.from("comments").update({ status: "visible" }).eq("id", reported);
    await admin.from("comment_reports").update({ status: "open" }).eq("comment_id", reported);
    await page.goto("/admin");
  };
  const found = item(page, `words from ${nickname}`);
  const press = (name: string) => found.getByRole("button", { name, exact: true }).click();
  const handled = page.getByText("Another admin already handled this. Reload the page.");

  for (const [mine, theirs] of [
    ["Hide", "hide"],
    ["Hide", "dismiss"],
    ["Dismiss reports", "dismiss"],
  ] as const) {
    await reset();
    await asOther(theirs);
    await press(mine);
    await expect(handled).toBeVisible();
  }
  await reset();
  await admin.from("comments").update({ status: "hidden" }).eq("id", reported);
  await page.goto("/admin");
  await asOther("unhide");
  await press("Unhide");
  await expect(handled).toBeVisible();
  await reset();
  await asOther("hide");
  await press("Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Delete comment" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Another admin already handled this. Reload the page.",
  );

  // What a student or the site did isn't blamed on an admin.
  await reset();
  must(await admin.rpc("delete_comment", { p_user: author.id, p_comment: reported }));
  await press("Hide");
  await expect(page.getByText("Its author already deleted this comment. Reload the page.")).toBeVisible();

  await page.goto("/admin");
  await admin.from("reports").update({ status: "fixed" }).eq("comment_id", mistake);
  const report = item(page, `The date is off, ${nickname}`);
  await report.getByRole("button", { name: "Fixed" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Done");
  await page.getByRole("dialog").getByRole("button", { name: "Mark as fixed" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Another admin already handled this. Reload the page.",
  );
  expect(await logOf(boss)).toEqual([]);
  await admin.from("moderation_log").delete().eq("admin_id", other.id);
  await removeUser(other);
});

test("a reported reply shows the comment it answers", async ({ page, scene }) => {
  const { nickname, author, mistake, reported } = scene;
  await admin
    .from("comments")
    .update({ parent_id: mistake, body: `Wrong, ${nickname}` })
    .eq("id", reported);
  await page.goto("/admin");
  const found = item(page, `Wrong, ${nickname}`);
  await expect(found.getByText(`In reply to ${nickname}`)).toBeVisible();
  await expect(found.locator("blockquote")).toHaveText(`The date is off, ${nickname}`);
  must(await admin.rpc("delete_comment", { p_user: author.id, p_comment: mistake }));
  await page.goto("/admin");
  await expect(found.getByText("In reply to a deleted comment")).toBeVisible();
});

test("the question page shows its open reports and links back to the queue", async ({ page, scene }) => {
  const { author, nickname } = scene;
  const report = must(
    await admin
      .from("reports")
      .insert({
        user_id: author.id,
        target_id: "sample-course.u1.q0002",
        kind: "confusing",
        message: `Two answers fit, ${nickname}`,
        created_at: LONG_AGO,
      })
      .select("id")
      .single(),
  ).id as number;
  await page.goto("/admin");
  await item(page, `Two answers fit, ${nickname}`)
    .getByRole("link", { name: /Question q0002/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Question q0002");
  const shown = page.getByRole("listitem").filter({ hasText: `Two answers fit, ${nickname}` });
  await expect(shown).toContainText("It's confusing");
  await shown.getByRole("link", { name: "Back to it in the queue" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin#report-${report}$`));
  await expect(page.locator(`#report-${report}`)).toContainText(`Two answers fit, ${nickname}`);
  await expect(page.locator(`#report-${report}`)).toBeInViewport();
});

test("the log opens when nothing on the page has a target to look up", async ({ page, scene }) => {
  expect((await page.goto("/admin/log?before=1"))!.status()).toBe(200);
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  const rows = must(
    await admin
      .from("moderation_log")
      .insert(
        Array.from({ length: 51 }, () => ({
          admin_id: scene.boss.id,
          action: "announcement_set",
          target: "announcement",
          note: scene.nickname,
        })),
      )
      .select("id"),
  ) as { id: number }[];
  expect((await page.goto(`/admin/log?before=${Math.max(...rows.map((r) => r.id)) + 1}`))!.status()).toBe(
    200,
  );
  await expect(page.getByRole("listitem").filter({ hasText: scene.nickname })).toHaveCount(50);
});
