import type { Locator, Page, Request } from "@playwright/test";
import { richText } from "../../lib/content/guide";
import type { Round } from "../../lib/play/round";
import { makeUser, removeUser, type TestUser } from "../support/local";
import { admin, expect, expectAccessible as axe, test } from "../support/e2e";

const PLAY = "/c/sample-course/u1/play";
const UNIT = "sample-course.u1";
const onPhone = () => test.info().project.name === "phone";

/** Keyboard only on the laptop project, touch only on the phone one. */
async function press(page: Page, target: Locator) {
  if (onPhone()) return target.tap();
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
  }
  throw new Error(`The keyboard can't reach ${target}`);
}

/** From the top of the page: otherwise axe measures the unit tabs while the sticky header covers half of them. */
async function expectAccessible(page: Page) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await axe(page);
}

/** The newest round the server dealt this student, with its answers. Only the test can see this. */
async function dealtTo(user: TestUser) {
  const { data } = await admin
    .from("activity_sessions")
    .select("id, choice_orders, score, finished_at")
    .eq("user_id", user.id)
    .order("started_at", { ascending: false })
    .limit(1)
    .single();
  return { id: data!.id as string, round: data!.choice_orders.round as Round, finished: !!data!.finished_at };
}
const xpOf = async (user: TestUser) => {
  const { data } = await admin.from("xp_events").select("amount, reason").eq("user_id", user.id);
  return data!.map((e) => e.amount as number);
};

async function open(page: Page, user: TestUser, game: string) {
  await page.goto(`${PLAY}/${game}`);
  await press(page, page.getByRole("button", { name: "Start" }));
  await expect(page.getByRole("button", { name: "Quit this round" })).toBeVisible();
  return dealtTo(user);
}
const score = (page: Page, name: string) =>
  page.locator("dl > div", { has: page.getByText(name, { exact: true }) }).locator("dd");

async function noSidewaysScroll(page: Page) {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(content).toBeLessThanOrEqual(screen!);
}

test("Order it says how it's scored before you start", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto(`${PLAY}/order`);
  await expect(page.getByText(/One out of place only costs you that one/)).toBeVisible();
});

test.describe("each game, start to finish by keyboard (laptop) and touch (phone)", () => {
  // Tabbing to every control takes a while on a busy computer.
  test.beforeEach(() => test.slow());
  test("Match, with one miss", async ({ page, student }) => {
    const { id, round } = await open(page, student, "match");
    if (round.game !== "match") throw new Error();
    await expect(
      page.getByRole("button").filter({ hasText: richText(round.definitions[5]!) }),
    ).toBeInViewport({
      ratio: 1,
    });
    await expectAccessible(page);
    await noSidewaysScroll(page);
    const terms = page.getByRole("region", { name: "Terms" }).getByRole("button");
    const definitions = page.getByRole("region", { name: "Definitions" }).getByRole("button");
    await press(page, terms.nth(0));
    await press(page, definitions.nth(round.answer[1]!));
    await expect(page.getByText(/^Not a match/)).toBeVisible();
    await expect(terms.nth(0)).toHaveAttribute("aria-pressed", "false");
    for (const [term, definition] of round.answer.entries()) {
      await press(page, definitions.nth(definition));
      await press(page, terms.nth(term));
      if (term < 5) await expect(terms.nth(term).getByLabel("Right")).toHaveAttribute("role", "img");
    }
    await expect(page.getByRole("heading", { name: "6 of 6 matched, 1 miss" })).toBeFocused();
    await expect(page.getByRole("heading", { name: "You missed these" })).toBeVisible();
    await expectAccessible(page);
    await noSidewaysScroll(page);
    const { data } = await admin.from("activity_sessions").select("score").eq("id", id).single();
    expect(await score(page, "Score").textContent()).toBe(String(data!.score));
    expect(data!.score).toBeGreaterThan(55);
    // Six pairs, less one miss. Finishing fast raises the score but not the XP.
    expect(await xpOf(student)).toEqual([55]);

    await press(page, page.getByRole("button", { name: "Add to flashcard review" }));
    await expect(page.getByText("1 card due now.")).toBeVisible();
    const cards = await student.client.from("card_state").select("card_id, unit_id, course_id, due, reps");
    expect(cards.data).toEqual([
      {
        card_id: round.cards[0]![0],
        unit_id: UNIT,
        course_id: "sample-course",
        due: expect.any(String),
        reps: 0,
      },
    ]);
    expect(Date.parse(cards.data![0]!.due)).toBeLessThanOrEqual(Date.now() + 1000);

    await press(page, page.getByRole("link", { name: "All games" }));
    await expect(page.getByRole("link", { name: /^Match/ })).toContainText(`Best ${data!.score}`);
  });

  test("Speed recall, until time runs out", async ({ page, student }) => {
    await page.clock.install();
    const { round } = await open(page, student, "recall");
    if (round.game !== "recall") throw new Error();
    await expectAccessible(page);
    await noSidewaysScroll(page);
    for (let i = 0; i < 4; i++) {
      const q = round.questions[i]!;
      await expect(page.getByText(richText(q.definition), { exact: true })).toBeVisible();
      const choice = i === 3 ? (q.answer + 1) % 4 : q.answer;
      const option = page.getByRole("button", { name: q.options[choice]!, exact: true });
      await expect(option).not.toHaveAttribute("aria-disabled");
      if (!onPhone() && i === 1) await page.keyboard.press(String(choice + 1));
      else await press(page, option);
      // "Right." is only up for a moment, so wait for the next question instead.
      await expect(
        page.getByText(richText(round.questions[i + 1]!.definition), { exact: true }),
      ).toBeVisible();
    }
    await page.clock.fastForward(60_000);
    await expect(page.getByRole("heading", { name: "3 of 4 right" })).toBeFocused();
    const missed = round.questions[3]!;
    await expect(page.getByRole("term").last()).toHaveText(missed.options[missed.answer]!);
    // 10 + 10 + 15 for the third in a row, minus 5.
    await expect(score(page, "Score")).toHaveText("30");
    await expect(score(page, "XP")).toHaveText("+15");
    expect(await xpOf(student)).toEqual([15]);
    await expectAccessible(page);
  });

  test("Order it, all six right", async ({ page, student }) => {
    const { round } = await open(page, student, "order");
    if (round.game !== "order") throw new Error();
    await expectAccessible(page);
    await noSidewaysScroll(page);
    const shown = round.items.map((_, i) => i);
    for (const [place, item] of round.answer.entries()) {
      const up = page.getByRole("button", { name: `Move up: ${round.items[item]}` });
      for (let at = shown.indexOf(item); at > place; at--) {
        await press(page, up);
        await expect(page.getByText(`${round.items[item]}: now ${at} of 6.`)).toBeAttached();
        shown.splice(at, 1);
        shown.splice(at - 1, 0, item);
      }
    }
    await page.waitForTimeout(1800);
    await press(page, page.getByRole("button", { name: "Check my order" }));
    await expect(page.getByRole("heading", { name: "6 of 6 in the right order" })).toBeFocused();
    await expect(page.getByRole("heading", { name: "The real order" })).toBeVisible();
    const marks = page.locator("ol svg");
    await expect(marks).toHaveCount(6);
    for (const mark of await marks.all()) await expect(mark).toHaveAttribute("role", "img");
    await expect(score(page, "XP")).toHaveText("+100");
    await expect(page.getByRole("button", { name: "Add to flashcard review" })).toHaveCount(0);
    await expectAccessible(page);
    await press(page, page.getByRole("button", { name: "Play again" }));
    await expect(page.getByRole("button", { name: "Check my order" })).toBeVisible();
  });

  test("Sort it, changing one answer on the way", async ({ page, student }) => {
    const { round } = await open(page, student, "sort");
    if (round.game !== "sort") throw new Error();
    await expectAccessible(page);
    await noSidewaysScroll(page);
    const buckets = page.getByRole("list", { name: "Categories" }).getByRole("button");
    for (const [item, bucket] of round.answer.entries()) {
      await expect(page.getByText(round.items[item]!, { exact: true })).toBeVisible();
      await press(page, buckets.nth(item === 0 ? (bucket + 1) % 3 : bucket));
      await expect(page.getByRole("button", { name: `Move ${round.items[item]}` })).toBeVisible();
    }
    await press(page, page.getByRole("button", { name: `Move ${round.items[0]}` }));
    await press(page, buckets.nth(round.answer[0]!));
    await page.waitForTimeout(3000);
    await press(page, page.getByRole("button", { name: "Check my answers" }));
    await expect(page.getByRole("heading", { name: "10 of 10 in the right place" })).toBeFocused();
    await expect(score(page, "Score")).toHaveText("100");
    await expectAccessible(page);
  });
});

test("dragging works too, with a mouse", async ({ page, student }) => {
  test.skip(onPhone(), "mouse");
  const drag = async (from: Locator, to: Locator, below = false) => {
    const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
    await page.mouse.move(a.x + 20, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + b.height / 2 + (below ? b.height / 3 : 0), { steps: 12 });
    await page.mouse.up();
  };
  const order = await open(page, student, "order");
  if (order.round.game !== "order") throw new Error();
  const rows = page.getByRole("list", { name: "Your order" }).getByRole("listitem");
  await drag(rows.nth(0).locator("[data-grip]"), rows.nth(3).locator("[data-grip]"), true);
  await expect(rows.nth(3)).toContainText(order.round.items[0]!);
  await expect(rows.nth(0)).toContainText(order.round.items[1]!);

  const sort = await open(page, student, "sort");
  if (sort.round.game !== "sort") throw new Error();
  const buckets = page.getByRole("list", { name: "Categories" }).getByRole("listitem");
  await drag(page.getByText(sort.round.items[0]!, { exact: true }), buckets.nth(2));
  const third = page.getByRole("region", { name: `In ${sort.round.buckets[2]}` });
  await expect(third.getByRole("button", { name: `Move ${sort.round.items[0]}` })).toBeVisible();
  // Let go anywhere else and nothing happens.
  await drag(page.getByText(sort.round.items[1]!, { exact: true }), page.getByRole("heading", { level: 1 }));
  await expect(page.getByText(sort.round.items[1]!, { exact: true })).toBeVisible();
});

test("a unit only offers the games it has content for", async ({ page, student }) => {
  expect(student.id).toBeTruthy();
  await page.goto(PLAY);
  const games = page.getByRole("main").getByRole("listitem").getByRole("link");
  await expect(games).toContainText(["Match", "Speed recall", "Order it", "Sort it"]);
  await expect(games.first()).toContainText("Not played");
  await expectAccessible(page);
  await noSidewaysScroll(page);
  await page.goto("/c/sample-course/u2/play");
  await expect(games).toContainText(["Match", "Speed recall", "Order it"]);
  await expect(games.filter({ hasText: "Sort it" })).toHaveCount(0);
  for (const path of ["/c/sample-course/u2/play/sort", `${PLAY}/chess`, `${PLAY}/constructor`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "That page doesn't exist" }), path).toBeVisible();
    await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
  }
});

test.describe("cheating", () => {
  test.beforeEach(() => test.skip(onPhone(), "Same server either way"));

  /** Every Server Action this page sends, in order. */
  function listen(page: Page) {
    const sent: Request[] = [];
    page.on("request", (r) => r.headers()["next-action"] && sent.push(r));
    return sent;
  }
  /** Sends a real request again with a different body, the way someone with dev tools would. */
  async function forge(page: Page, real: Request, input: unknown) {
    const response = await page.request.post(real.url(), {
      headers: await real
        .allHeaders()
        .then((all) =>
          Object.fromEntries(
            Object.entries(all).filter(([k]) => !k.startsWith(":") && k !== "content-length"),
          ),
        ),
      data: JSON.stringify([input]),
    });
    const line = /^\d+:(\{"(?:error|result|correct|ok|session)".*\})$/m.exec(await response.text());
    expect(line, "the action answered").toBeTruthy();
    return JSON.parse(line![1]!);
  }
  /** Puts a copy of a round in the database as if it was dealt `age` ms ago. */
  async function copy(owner: TestUser, game: string, round: Round, age: number, life = 3_600_000) {
    const { data, error } = await admin
      .from("activity_sessions")
      .insert({
        user_id: owner.id,
        kind: "game",
        ref: game,
        course_id: "sample-course",
        unit_id: UNIT,
        choice_orders: { round, turn: 0 },
        started_at: new Date(Date.now() - age).toISOString(),
        expires_at: new Date(Date.now() - age + life).toISOString(),
      })
      .select("id")
      .single();
    if (error) throw error;
    return data.id as string;
  }
  const row = async (id: string) =>
    (await admin.from("activity_sessions").select("score, finished_at").eq("id", id).single()).data!;

  test("fast, late, made-up, stolen, and repeated finishes earn nothing", async ({ page, student }) => {
    const sent = listen(page);
    const { id, round } = await open(page, student, "order");
    if (round.game !== "order") throw new Error();
    await page.waitForTimeout(1800);
    await page.getByRole("button", { name: "Check my order" }).click();
    await expect(page.getByRole("heading", { name: /in the right order/ })).toBeVisible();
    const real = sent.at(-1)!;
    const paid = await xpOf(student);
    const firstScore = (await row(id)).score;

    const answer = round.answer;
    const repeat = await forge(page, real, { session: id, answer });
    expect(repeat.result.score).toBe(firstScore);

    const fast = await copy(student, "order", round, 0);
    expect((await forge(page, real, { session: fast, answer })).error).toMatch(/too fast/);
    // Past the limit plus 5 seconds, even when the database row itself hasn't expired.
    const late = await copy(student, "order", round, 606_000);
    expect((await forge(page, real, { session: late, answer })).error).toMatch(/Time ran out/);
    const expired = await copy(student, "order", round, 10_000, 5_000);
    expect((await forge(page, real, { session: expired, answer })).error).toMatch(/Time ran out/);

    const open1 = await copy(student, "order", round, 60_000);
    for (const extra of [{ score: 9999 }, { xp: 100 }, { ms: 60_000 }])
      expect((await forge(page, real, { session: open1, answer, ...extra })).error).toBeTruthy();
    expect((await forge(page, real, { session: open1, answer: [0, 0, 0, 0, 0, 0] })).error).toBeTruthy();

    const victim = await makeUser("victim");
    const theirs = await copy(victim, "order", round, 60_000);
    expect((await forge(page, real, { session: theirs, answer })).error).toBeTruthy();
    expect(await xpOf(victim)).toEqual([]);

    for (const refused of [fast, late, expired, open1, theirs])
      expect(await row(refused)).toEqual({ score: null, finished_at: null });
    await removeUser(victim);
    expect(await xpOf(student)).toEqual(paid);

    // Two at the same moment: one pays, the other gets the same result back.
    const results = await Promise.all([1, 2].map(() => forge(page, real, { session: open1, answer })));
    expect(results.map((r) => r.result.score)).toEqual([100, 100]);
    expect(await xpOf(student)).toHaveLength(paid.length + 1);
  });

  test("live moves are timed and kept by the server", async ({ page, student }) => {
    const sent = listen(page);
    const { id, round } = await open(page, student, "match");
    if (round.game !== "match") throw new Error();
    const start = sent.at(-1)!;
    const dealt = await (await start.response())!.text();
    expect(dealt).toContain(round.terms[0]);
    for (const secret of ['"answer"', '"cards"', '"moves"', ".term."]) expect(dealt).not.toContain(secret);
    expect(
      (await student.client.from("activity_sessions").select("choice_orders").eq("id", id)).error,
    ).toBeTruthy();

    await page.getByRole("region", { name: "Terms" }).getByRole("button").nth(0).click();
    await page.getByRole("region", { name: "Definitions" }).getByRole("button").nth(round.answer[1]!).click();
    await expect(page.getByText(/^Not a match/)).toBeVisible();
    const real = sent.at(-1)!;

    const pair = (a: number) => ({ a, b: round.answer[a]! });
    const fresh = await copy(student, "match", round, 0);
    expect((await forge(page, real, { session: fresh, ...pair(0) })).error).toMatch(/too fast/);
    const late = await copy(student, "match", round, 186_000);
    expect((await forge(page, real, { session: late, ...pair(0) })).error).toMatch(/Time ran out/);
    // Sent all at once: every move that counted is saved, and no two are closer than 300 ms on the server's clock.
    const burst = await copy(student, "match", round, 60_000);
    const replies = await Promise.all(
      [0, 1, 2, 3, 4, 5].map((a) => forge(page, real, { session: burst, ...pair(a) })),
    );
    const { data } = await admin.from("activity_sessions").select("choice_orders").eq("id", burst).single();
    const { moves } = data!.choice_orders.round as typeof round;
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.length).toBeLessThan(6);
    expect(replies.filter((r) => r.correct)).toHaveLength(moves.length);
    for (const [n, m] of moves.slice(1).entries()) expect(m.ms - moves[n]!.ms).toBeGreaterThanOrEqual(300);

    const victim = await makeUser("victim");
    const theirs = await copy(victim, "match", round, 60_000);
    expect((await forge(page, real, { session: theirs, ...pair(0) })).error).toBeTruthy();
    await removeUser(victim);
    expect(await xpOf(student)).toEqual([]);
  });

  test("100 XP a round and 300 XP per game per day", async ({ page, student }) => {
    const sent = listen(page);
    const { round } = await open(page, student, "sort");
    if (round.game !== "sort") throw new Error();
    const start = sent.at(-1)!;
    expect(start).toBeTruthy();
    // The database is the last word, whatever it's asked for.
    const pay = async (game: string, xp: number) => {
      const session = await copy(student, game, round, 60_000);
      const args = { p_user: student.id, p_session: session, p_score: 1, p_xp: xp, p_result: {} };
      return (await admin.rpc("finish_game", args)).data.result.xp as number;
    };
    expect([await pay("sort", 5000), await pay("sort", 100), await pay("sort", 60)]).toEqual([100, 100, 60]);

    // And through the page: a perfect round worth 100 only has 40 left to give.
    for (const [item, bucket] of round.answer.entries()) {
      await expect(page.getByText(round.items[item]!, { exact: true })).toBeVisible();
      await page.getByRole("list", { name: "Categories" }).getByRole("button").nth(bucket).click();
    }
    await page.waitForTimeout(3000);
    await page.getByRole("button", { name: "Check my answers" }).click();
    await expect(score(page, "XP")).toHaveText("+40");
    await expect(page.getByText(/all the XP Sort it gives in a day/)).toBeVisible();
    expect(await pay("sort", 100)).toBe(0);
    expect(await pay("order", 100)).toBe(100);
  });

  test("says which XP limit you hit", async ({ page, student }) => {
    await page.clock.install();
    // A perfect streak in Speed recall is worth more than a round can pay.
    const { id, round } = await open(page, student, "recall");
    if (round.game !== "recall") throw new Error();
    const moves = round.questions.slice(0, 20).map((q, i) => ({ a: i, b: q.answer, ms: 1000 * (i + 1) }));
    const played = { choice_orders: { round: { ...round, moves }, turn: 20 } };
    await admin.from("activity_sessions").update(played).eq("id", id);
    await page.clock.runFor(61_000);
    await expect(score(page, "XP")).toHaveText("+100");
    await expect(page.getByText("A round can give up to 100 XP, and you got all of it.")).toBeVisible();
    await expect(page.getByText(/in a day|for today/)).toHaveCount(0);

    // 1,390 earned elsewhere leaves 10 of the 1,500 a day.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
    for (const amount of [500, 500, 390])
      await admin.rpc("award_xp", {
        p_user: student.id,
        p_amount: amount,
        p_reason: "test",
        p_ref: null,
        p_course: null,
      });
    const { data: day } = await admin
      .from("daily_activity")
      .select("xp")
      .eq("user_id", student.id)
      .eq("day", today)
      .single();
    expect(day!.xp).toBe(1490);
    const order = await open(page, student, "order");
    if (order.round.game !== "order") throw new Error();
    await admin
      .from("activity_sessions")
      .update({ choice_orders: { round: { ...order.round, answer: [0, 1, 2, 3, 4, 5] }, turn: 0 } })
      .eq("id", order.id);
    await page.waitForTimeout(1800);
    await page.getByRole("button", { name: "Check my order" }).click();
    await expect(score(page, "XP")).toHaveText("+10");
    await expect(page.getByText(/all the XP you can earn on Bellcurve today/)).toBeVisible();
  });

  test("adding to review only moves the due date, and only on your own cards", async ({ page, student }) => {
    const { round } = await open(page, student, "order");
    if (round.game !== "order") throw new Error();
    const card = { card_id: `${UNIT}.term.toll-war`, unit_id: UNIT, course_id: "sample-course" };
    const known = { ...card, due: "2030-01-01T00:00:00Z", stability: 12.5, reps: 4, state: 2 };
    expect((await student.client.from("card_state").insert(known)).error).toBeNull();
    const friend = await makeUser("friend");
    expect((await friend.client.from("card_state").insert(known)).error).toBeNull();

    // Reverse the right order, so at most one is in order.
    const shown = round.items.map((_, i) => i);
    for (const [place, item] of [...round.answer].reverse().entries())
      for (let at = shown.indexOf(item); at > place; at--) {
        await page.getByRole("button", { name: `Move up: ${round.items[item]}` }).click();
        shown.splice(at, 1);
        shown.splice(at - 1, 0, item);
      }
    await page.waitForTimeout(1800);
    await page.getByRole("button", { name: "Check my order" }).click();
    await expect(page.getByRole("heading", { name: "1 of 6 in the right order" })).toBeVisible();
    const button = page.getByRole("button", { name: "Add to flashcard review" });
    const { data: ended } = await admin
      .from("activity_sessions")
      .select("result")
      .eq("user_id", student.id)
      .single();
    const expected = [...(ended!.result.cards as string[])].sort();
    expect(expected.length).toBeGreaterThan(0);
    await button.click();
    await expect(page.getByText(/due now\./)).toBeVisible();
    const { data } = await student.client.from("card_state").select("*").order("card_id");
    expect(data!.map((c) => c.card_id)).toEqual([...new Set([...expected, card.card_id])].sort());
    const old = data!.find((c) => c.card_id === card.card_id)!;
    expect(old).toMatchObject({ stability: 12.5, reps: 4, state: 2 });
    if (expected.includes(card.card_id)) expect(Date.parse(old.due)).toBeLessThanOrEqual(Date.now() + 1000);
    const theirs = await friend.client.from("card_state").select("due").single();
    expect(theirs.data!.due).toBe("2030-01-01T00:00:00+00:00");
    await removeUser(friend);
  });
});

test("the clock speaks up twice in Speed recall", async ({ page, student }) => {
  await page.clock.install();
  await open(page, student, "recall");
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
  await expect(page.getByText(/seconds left\.$/)).toHaveCount(0);
  await page.clock.fastForward(31_000);
  await expect(page.getByText("30 seconds left.")).toBeAttached();
  await page.clock.fastForward(20_000);
  await expect(page.getByText("10 seconds left.")).toBeAttached();
});

test("going offline ends a live round, says so, and offers a new one once back", async ({
  page,
  student,
}) => {
  const { id, round } = await open(page, student, "recall");
  if (round.game !== "recall") throw new Error();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: round.questions[0]!.options[0]!, exact: true }).click();
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeFocused();
  await expect(page.getByText("This round can't go on offline, and it won't count.")).toBeVisible();
  await expect(page.getByText("answers will save")).toHaveCount(0);
  const again = page.getByRole("button", { name: "Start a new round" });
  await expect(again).toBeDisabled();
  await page.context().setOffline(false);
  await expect(again).toBeEnabled();
  await expectAccessible(page);
  await again.click();
  await expect(page.getByRole("button", { name: "Quit this round" })).toBeVisible();
  expect((await dealtTo(student)).id).not.toBe(id);
  const { data } = await admin.from("activity_sessions").select("finished_at").eq("id", id).single();
  expect(data!.finished_at).toBeNull();
});

test("Order it keeps your order if you check it offline, because it can still count", async ({
  page,
  student,
}) => {
  const { round } = await open(page, student, "order");
  if (round.game !== "order") throw new Error();
  await page.getByRole("button", { name: `Move down: ${round.items[0]}` }).click();
  await page.waitForTimeout(1800);
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Check my order" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your answers are still here" })).toBeVisible();
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: /of 6 in the right order/ })).toBeVisible();
});

/** Makes the server think the round started this long ago. */
const age = async (id: string, ms: number, limit: number) => {
  const started = Date.now() - ms;
  const row = {
    started_at: new Date(started).toISOString(),
    expires_at: new Date(started + limit).toISOString(),
  };
  expect((await admin.from("activity_sessions").update(row).eq("id", id)).error).toBeNull();
};
const show = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((to) => {
    Object.defineProperty(document, "visibilityState", { value: to, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);

test("a locked phone doesn't stop the clock, and coming back late is explained", async ({
  page,
  student,
}) => {
  await page.clock.install();
  await page.goto(`${PLAY}/recall`);
  await expect(page.getByText(/clock keeps running if you leave/)).toBeVisible();
  const { id } = await open(page, student, "recall");
  await show(page, "hidden");
  await age(id, 300_000, 65_000);
  // A sleeping phone stops the page's own timer too, so only the date has moved on.
  await page.clock.setSystemTime(Date.now() + 300_000);
  await show(page, "visible");
  await expect(page.getByRole("heading", { name: "Time ran out while you were away" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Start a new round" }).click();
  await expect(page.getByRole("timer")).toContainText("1:00");
  expect((await dealtTo(student)).id).not.toBe(id);
  expect(await xpOf(student)).toEqual([]);
});

test("quitting asks first, but only once there's something to lose", async ({ page, student }) => {
  await open(page, student, "sort");
  const quit = page.getByRole("button", { name: "Quit this round" });
  await press(page, quit);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  for (const game of ["sort", "match"]) {
    const { round } = await open(page, student, game);
    if (round.game === "sort")
      await page.getByRole("list", { name: "Categories" }).getByRole("button").first().click();
    if (round.game === "match") {
      await page.getByRole("region", { name: "Terms" }).getByRole("button").first().click();
      await page.getByRole("region", { name: "Definitions" }).getByRole("button").first().click();
      await expect(page.getByText(/^(Not a match|That's)/)).toBeVisible();
    }
    await press(page, quit);
    const dialog = page.getByRole("dialog", { name: "Quit this round?" });
    await expect(dialog).toBeVisible();
    if (round.game === "sort") await expectAccessible(page);
    await press(page, dialog.getByRole("button", { name: "Keep playing" }));
    await expect(dialog).toBeHidden();
    await press(page, quit);
    await press(page, dialog.getByRole("button", { name: "Quit", exact: true }));
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  }
});
