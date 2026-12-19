// The limits a cheating script would run into. Most of these call the database directly, so they run once.
import type { Page } from "@playwright/test";
import { admin, expect, test } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";

test.skip(({ isMobile }) => isMobile, "Nothing here depends on screen size.");

const UNIT = "sample-course.u1";
const times = <T>(n: number, work: (i: number) => PromiseLike<T>) =>
  Promise.all(Array.from({ length: n }, (_, i) => work(i)));
const call = async (name: string, args: object) => {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw error;
  return data;
};
const xpOf = async (user: string, reason = "%") => {
  const { data } = await admin.from("xp_events").select("amount").eq("user_id", user).like("reason", reason);
  return data!.reduce((sum, e) => sum + e.amount, 0);
};
const secondsOf = async (user: string) => {
  const { data } = await admin.from("study_time").select("seconds").eq("user_id", user);
  return data!.reduce((sum, r) => sum + r.seconds, 0);
};

test.describe("XP", () => {
  test("a script that spams awards stops at 1,500 a day", async ({ student }) => {
    const award = (i: number) =>
      call("award_xp", {
        p_user: student.id,
        p_amount: i % 2 ? 100_000 : 70,
        p_reason: "topic_quiz",
        p_ref: `q${i}`,
        p_course: "sample-course",
      });
    const granted = await times(40, award);
    expect(granted.reduce((a, b) => a + b, 0)).toBe(1500);
    expect(await xpOf(student.id)).toBe(1500);
    expect(await award(99)).toBe(0);
    const day = await admin.from("daily_activity").select("xp").eq("user_id", student.id).single();
    expect(day.data?.xp).toBe(1500);
  });

  test("a game pays at most 100 a round and 300 a day, and a round pays once", async ({ student }) => {
    const round = async (game: string) => {
      const { data, error } = await admin
        .from("activity_sessions")
        .insert({
          user_id: student.id,
          kind: "game",
          ref: game,
          course_id: "sample-course",
          unit_id: UNIT,
          expires_at: new Date(Date.now() + 600_000).toISOString(),
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    };
    const finish = (session: string) =>
      call("finish_game", {
        p_user: student.id,
        p_session: session,
        p_score: 9999,
        p_xp: 9999,
        p_result: {},
      });

    const first = await round("match");
    await times(8, () => finish(first));
    expect(await xpOf(student.id, "game_match")).toBe(100);

    for (const game of ["match", "recall", "order", "sort"]) {
      const sessions = await times(5, () => round(game));
      await times(5, (i) => finish(sessions[i]!));
      expect(await xpOf(student.id, `game_${game}`), game).toBe(300);
    }
    await times(10, (i) =>
      call("award_xp", {
        p_user: student.id,
        p_amount: 500,
        p_reason: "unit_test",
        p_ref: `q${i}`,
        p_course: "sample-course",
      }),
    );
    expect(await xpOf(student.id)).toBe(1500);
  });
});

test.describe("study time", () => {
  const beat = (user: string, unit = UNIT) =>
    call("heartbeat", {
      p_user: user,
      p_course: "sample-course",
      p_unit: unit,
      p_place: "learn",
      p_active: true,
    });
  const lastBeat = (user: string, secondsAgo: number, more: object = {}) =>
    admin
      .from("study_time")
      .update({ last_beat_at: new Date(Date.now() - secondsAgo * 1000).toISOString(), ...more })
      .eq("user_id", user);

  test("the database counts 30 seconds a beat at most, and 4 hours a day", async ({ student }) => {
    await times(20, (i) => beat(student.id, i % 2 ? UNIT : "sample-course.u2"));
    expect(await secondsOf(student.id), "20 at once, in two units").toBe(30);
    await lastBeat(student.id, 15);
    await beat(student.id);
    expect(await secondsOf(student.id), "too soon").toBe(30);
    await lastBeat(student.id, 3600);
    await beat(student.id);
    expect(await secondsOf(student.id), "an hour later").toBe(60);
    await admin.from("study_time").delete().eq("user_id", student.id).neq("unit_id", UNIT);
    for (let i = 0; i < 3; i++) {
      await lastBeat(student.id, 60, i ? {} : { seconds: 4 * 3600 - 10 });
      await beat(student.id);
    }
    expect(await secondsOf(student.id), "daily limit").toBe(4 * 3600);
  });

  test("the heartbeat address refuses other sites and made-up units", async ({
    page,
    student,
    baseURL,
    playwright,
  }) => {
    const post = (data: unknown, headers: Record<string, string> = { origin: baseURL! }) =>
      page.request.post("/api/heartbeat", { data, headers });
    const good = { unit: UNIT, tab: "learn", beat: true };

    for (const headers of [
      {},
      { origin: "https://evil.example" },
      { origin: "null" },
      { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
      { origin: "https://x.localhost", "sec-fetch-site": "same-site" },
    ] as Record<string, string>[])
      expect((await post(good, headers)).status(), JSON.stringify(headers)).toBe(403);
    for (const body of [
      { ...good, unit: "sample-course.u99" },
      { ...good, unit: "__proto__.u1" },
      { ...good, unit: "sample-course" },
      { ...good, tab: "settings" },
      { ...good, beat: "yes" },
      { ...good, tab: "community" },
      { ...good, beat: false },
      { ...good, seconds: 5000, beat: undefined },
      [],
    ])
      expect((await post(body)).status(), JSON.stringify(body)).toBe(204);
    expect((await post({ ...good, unit: "x".repeat(600) })).status()).toBe(413);
    expect(await secondsOf(student.id)).toBe(0);

    const replies = await times(20, () => post(good));
    expect(new Set(replies.map((r) => r.status()))).toEqual(new Set([204]));
    expect(await Promise.all(replies.map((r) => r.text()))).toEqual(replies.map(() => ""));
    expect(await secondsOf(student.id)).toBe(30);

    const visitor = await playwright.request.newContext({ baseURL });
    const signedOut = await visitor.post("/api/heartbeat", { data: good, headers: { origin: baseURL! } });
    expect(signedOut.status()).toBe(401);
    await visitor.dispose();
  });

  /** Playwright can't read what a beacon carries, so the page hands over a copy. */
  async function watch(page: Page) {
    let beats = 0;
    await page.exposeFunction("sawBeacon", (body: string) => {
      if (JSON.parse(body).beat) beats++;
    });
    await page.addInitScript(() => {
      // Playwright's own scripts count as a user gesture. In a page nobody has touched, this is false.
      Object.defineProperty(navigator, "userActivation", { value: { hasBeenActive: false } });
      const send = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, body) => {
        void (body as Blob).text().then((window as unknown as { sawBeacon: (b: string) => void }).sawBeacon);
        return send(url, body);
      };
    });
    await page.clock.install();
    return async () => {
      await page.evaluate(() => new Blob(["x"]).text());
      return beats;
    };
  }
  /** Waits until the timer is running, so it sees what the test does next. */
  const open = (page: Page, tab: string) =>
    Promise.all([page.waitForRequest("**/api/heartbeat"), page.goto(`/c/sample-course/u1/${tab}`)]);
  const minutes = (page: Page, n: number) => page.clock.runFor(n * 60_000);

  test("only a visible tab someone is using sends beats", async ({ page, student }) => {
    const beats = await watch(page);
    await open(page, "learn");
    await minutes(page, 10);
    expect(await beats(), "opened and never touched").toBe(0);
    expect(await secondsOf(student.id)).toBe(0);

    await page.keyboard.press("Shift");
    await minutes(page, 10);
    // One key press is good for a minute. The second beat falls right on the edge of it.
    expect([1, 2]).toContain(await beats());
    await expect.poll(() => secondsOf(student.id)).toBe(30);

    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await beats(), "the rest goes out on leaving").toBe(2);
    await page.keyboard.press("Shift");
    await minutes(page, 5);
    expect(await beats(), "hidden").toBe(2);
  });

  test("practice and play count, and community doesn't", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    const beats = await watch(page);
    for (const [tab, expected] of [
      ["practice", 1],
      ["play", 2],
      ["community", 2],
    ] as const) {
      await open(page, tab);
      await page.keyboard.press("Shift");
      await page.clock.runFor(31_000);
      expect(await beats(), tab).toBe(expected);
    }
  });

  test("leaving sends what's left, and switching tabs doesn't lose time", async ({ page, student }) => {
    expect(student.id).toBeTruthy();
    const beats = await watch(page);
    await open(page, "learn");
    await page.keyboard.press("Shift");
    await page.clock.runFor(15_000);
    const tabs = page.getByRole("navigation", { name: "Unit" });
    await tabs.getByRole("link", { name: "Practice" }).click();
    await page.waitForURL(/practice$/);
    await page.clock.runFor(12_000);
    expect(await beats()).toBe(0);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Courses" }).click();
    await page.waitForURL(/courses$/);
    await expect.poll(beats).toBe(1);
  });

  test("time spent offline is worth one beat", async ({ page, student, context }) => {
    const beats = await watch(page);
    await open(page, "learn");
    await context.setOffline(true);
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Shift");
      await page.clock.runFor(55_000);
    }
    expect(await beats()).toBe(0);
    await context.setOffline(false);
    await page.clock.runFor(2_000);
    await expect.poll(() => secondsOf(student.id)).toBe(30);
    expect(await beats()).toBe(1);
  });
});

test("groups: 30 members at most, and only members can see one", async ({ page, student: owner }) => {
  test.setTimeout(120_000);
  const others: string[] = [];
  try {
    for (let i = 0; i < 30; i++) {
      const { data, error } = await admin.auth.admin.createUser({
        email: `test-member-${crypto.randomUUID()}@bcp.org`,
        email_confirm: true,
      });
      if (error) throw error;
      others.push(data.user.id);
    }
    await times(30, (i) =>
      admin
        .from("profiles")
        .update({ nickname: `Member ${i + 1}` })
        .eq("id", others[i]!),
    );
    const { id } = await call("create_group", { p_user: owner.id, p_name: "Full house" });
    const look = (user: string) => call("get_group", { p_user: user, p_group: id });
    const board = (user: string) =>
      call("get_leaderboard", { p_user: user, p_period: "week", p_scope: "group", p_scope_id: id });
    const { code, members } = await look(owner.id);
    expect(members).toHaveLength(1);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    const join = (user: string) => call("join_group", { p_user: user, p_code: code });

    expect(await look(others[0]!)).toBeNull();
    const joined = await times(30, (i) => join(others[i]!));
    expect(joined.filter((r) => r.error === "full")).toHaveLength(1);
    expect((await look(owner.id)).members).toHaveLength(30);
    const outsider = others[joined.findIndex((r) => r.error)]!;
    const inside = others.filter((m) => m !== outsider);

    // Everyone beats the owner, and one student hides.
    const hidden = inside[0]!;
    await times(29, (i) =>
      call("award_xp", {
        p_user: inside[i]!,
        p_amount: 40 + i,
        p_reason: "unit_test",
        p_ref: "q",
        p_course: "sample-course",
      }),
    );
    await call("award_xp", {
      p_user: owner.id,
      p_amount: 5,
      p_reason: "unit_test",
      p_ref: "q",
      p_course: "sample-course",
    });
    await admin.from("profiles").update({ visible: false, nickname: "Hidden One" }).eq("id", hidden);

    expect(await board(outsider)).toEqual([]);
    const rows = await board(owner.id);
    expect(rows).toHaveLength(26);
    expect(rows.at(-1)).toEqual({ rank: 29, nickname: "student T.", xp: 5, is_me: true });
    expect(Object.keys(rows[0]).sort()).toEqual(["is_me", "nickname", "rank", "xp"]);
    expect(JSON.stringify(rows)).not.toContain("Hidden One");
    for (const period of ["week", "all"])
      for (const scope of ["everyone", "course"])
        expect(
          JSON.stringify(
            await call("get_leaderboard", {
              p_user: hidden,
              p_period: period,
              p_scope: scope,
              p_scope_id: "sample-course",
              p_limit: 100,
            }),
          ),
        ).not.toContain("Hidden One");

    // The page pins your own row under the top 25.
    await page.goto(`/leaderboard?group=${id}`);
    const table = page.getByRole("table");
    await expect(table.getByRole("row")).toHaveCount(27);
    await expect(table.getByRole("row").last()).toContainText("(you)");
    await expect(table.getByRole("row").last()).toContainText("29");

    const keys = (await look(owner.id)).members as { key: string; isMe: boolean; nickname: string }[];
    const target = keys.find((m) => !m.isMe && m.nickname !== "Hidden One")!;
    const targetId = others[Number(target.nickname.split(" ")[1]) - 1]!;
    const remove = (by: string, key: string) =>
      call("remove_group_member", { p_user: by, p_group: id, p_key: key });
    expect(await remove(hidden, target.key), "only the owner removes").toBe(false);
    expect(await call("delete_group", { p_user: hidden, p_group: id }), "only the owner deletes").toBe(false);
    expect(await look(targetId)).not.toBeNull();
    expect(await remove(owner.id, target.key)).toBe(true);
    expect(await look(targetId)).toBeNull();
    expect(await board(targetId)).toEqual([]);
  } finally {
    await times(others.length, (i) => admin.auth.admin.deleteUser(others[i]!));
  }
});

test("leaving hands the group to the next person, and an empty group goes away", async ({ student }) => {
  const next = await makeUser("next");
  try {
    const { id } = await call("create_group", { p_user: student.id, p_name: "Handoff" });
    const { code } = await call("get_group", { p_user: student.id, p_group: id });
    await call("join_group", { p_user: next.id, p_code: code });
    await call("leave_group", { p_user: student.id, p_group: id });
    expect(await call("get_group", { p_user: student.id, p_group: id })).toBeNull();
    expect((await call("get_group", { p_user: next.id, p_group: id })).isOwner).toBe(true);
    await call("leave_group", { p_user: next.id, p_group: id });
    expect((await admin.from("groups").select("id").eq("id", id)).data).toEqual([]);
  } finally {
    await removeUser(next);
  }
});
