import type { Page, Response } from "@playwright/test";
import type { Question } from "@/lib/content/types";
import sample from "../support/sample";
import { admin, expect, expectAccessible, signInAs, test } from "../support/e2e";
import { makeUser, removeUser } from "../support/local";

const U1 = "/c/sample-course/u1/practice";
const U2 = "/c/sample-course/u2/practice";
const questions = new Map<string, Question>(sample.units.flatMap((u) => u.questions).map((q) => [q.id, q]));
const isAction = (r: Response) => r.request().method() === "POST" && !!r.request().headers()["next-action"];
const plain = (value: unknown): string =>
  typeof value === "string" ? value : (value as unknown[]).filter((p) => typeof p === "string").join("");

async function begin(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/session=/);
  await expect(page.locator("#prompt")).toBeVisible();
  return new URL(page.url()).searchParams.get("session")!;
}
const rowOf = async (session: string) => {
  const { data } = await admin.from("activity_sessions").select("*").eq("id", session).single();
  return data as {
    item_ids: string[];
    choice_orders: Record<string, string>;
    finished_at: string | null;
    result: unknown;
  };
};
/** Where the right choice sits on this student's screen. */
const rightIndex = (row: Awaited<ReturnType<typeof rowOf>>, id: string) =>
  row.choice_orders[id]!.indexOf(questions.get(id)!.answer!);
const current = async (page: Page, row: Awaited<ReturnType<typeof rowOf>>) => {
  const place = await page
    .getByText(/^\d+ of \d+$/)
    .first()
    .textContent();
  return questions.get(row.item_ids[Number(place!.split(" ")[0]) - 1]!)!;
};

/** Answers the question on screen with only the keyboard. */
async function answerByKey(page: Page, row: Awaited<ReturnType<typeof rowOf>>, right: boolean) {
  const q = await current(page, row);
  if (q.kind === "mcq") {
    const i = rightIndex(row, q.id);
    await page.keyboard.press(String((right ? i : (i + 1) % 4) + 1));
    await page.keyboard.press("Enter");
  } else if (q.kind === "numeric") {
    await page.keyboard.press("Tab");
    await page.keyboard.type(right ? String(q.numeric!.value) : "987654");
    await page.keyboard.press("Enter");
  } else {
    await page.keyboard.press("Tab");
    await page.keyboard.type("Workers won the vote in 1769.");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Check off each point")).toBeVisible();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await page.keyboard.press("Enter");
  }
  await expect(page.getByText(/^(Correct|Not quite|You gave yourself)/)).toBeVisible();
  return q;
}

test("nothing sent to the browser gives an answer away before it's submitted", async ({ page, student }) => {
  const bodies: Promise<{ url: string; body: string }>[] = [];
  page.on("response", (r) => {
    if (r.status() < 300)
      bodies.push(
        r.text().then(
          (body) => ({ url: r.url(), body }),
          () => ({ url: r.url(), body: "" }),
        ),
      );
  });
  const session = await begin(page, `${U1}?topic=1-1-salt-towns`);
  const row = await rowOf(session);
  expect(row.item_ids).toContain("sample-course.u1.q0001");

  const answered = new Set<string>();
  const check = async () => {
    await page.waitForLoadState("networkidle");
    const seen = await Promise.all(bodies);
    expect(seen.some((s) => s.body.length > 1000)).toBe(true);
    const all = seen.map((s) => s.body).join("\n");
    for (const id of row.item_ids) {
      const q = questions.get(id)!;
      const secrets = [
        ...(q.choices ?? []).map((c) => c.explanation),
        q.explanation,
        ...(q.rubric ?? []).map((r) => r.point),
      ];
      for (const s of secrets)
        if (s && !answered.has(id)) expect(all, `${id} leaked`).not.toContain(plain(s));
    }
    if (!answered.has("sample-course.u1.q0001")) expect(all).not.toContain("ZQX-ANSWER-CANARY");
    expect(all).not.toMatch(/\\?"(tolerance|rubricPoint|item_ids|choice_orders)\\?"/);
    if (!answered.size) expect(all).not.toMatch(/\\?"(explanations?|rubric)\\?":/);
    return all;
  };
  await page.reload();
  await check();
  for (let i = 0; i < row.item_ids.length; i++) {
    const q = await answerByKey(page, row, true);
    answered.add(q.id);
    const all = await check();
    if (q.id === "sample-course.u1.q0001") expect(all).toContain("ZQX-ANSWER-CANARY");
    if (i < row.item_ids.length - 1) await page.keyboard.press("ArrowRight");
  }
  expect(student.id).toBeTruthy();
});

test("a whole quiz with only the keyboard, through a refresh, to results", async ({ page, student }) => {
  const session = await begin(page, `${U1}?topic=1-3-lantern-strike`);
  const row = await rowOf(session);
  expect(row.item_ids).toHaveLength(6);
  await expectAccessible(page);
  const first = await answerByKey(page, row, false);
  await expectAccessible(page);
  await page.keyboard.press("ArrowRight");
  await answerByKey(page, row, true);
  await page.keyboard.press("ArrowRight");
  const prompt = await page.locator("#prompt").textContent();
  const choices = await page.getByRole("radiogroup").textContent();

  await page.reload();
  await expect(page.locator("#prompt")).toHaveText(prompt!);
  expect(await page.getByRole("radiogroup").textContent()).toBe(choices);
  await expect(page.getByText("3 of 6")).toBeVisible();
  expect((await rowOf(session)).item_ids).toEqual(row.item_ids);

  for (let i = 2; i < 6; i++) {
    await answerByKey(page, row, true);
    await page.keyboard.press(i % 2 ? "ArrowRight" : "Enter");
  }
  // The written answer isn't part of the score: 4 of 5 graded questions.
  await expect(page.getByRole("heading", { name: "4 of 5" })).toBeVisible();
  await expect(page.getByText("Up to Familiar")).toBeVisible();
  await expect(page.getByText(/You missed one on/)).toBeVisible();
  await expect(page.getByText("+40")).toBeVisible();
  await expectAccessible(page);
  await page.getByText(plain(first.prompt)).click();
  await expect(page.getByText(/Why not/).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "4 of 5" })).toBeVisible();
  const { data: mastery } = await admin.from("topic_mastery").select("level").eq("user_id", student.id);
  expect(mastery).toEqual([{ level: "familiar" }]);
  const { data: mistakes } = await admin.from("mistakes").select("question_id").eq("user_id", student.id);
  expect(mistakes).toEqual([{ question_id: first.id }]);
});

test("a retried or forged submit can't change an answer, pay twice, or reach another student's quiz", async ({
  page,
  student,
}) => {
  const session = await begin(page, `${U1}?topic=1-2-river-compact`);
  const row = await rowOf(session);
  const request = page.waitForRequest((r) => !!r.headers()["next-action"]);
  const q = await answerByKey(page, row, true);
  const sent = await request;
  const call = async (change: object, raw?: unknown) => {
    const [input] = JSON.parse(sent.postData()!) as [object];
    const { cookie: _, "content-length": __, ...headers } = sent.headers();
    const r = await page.request.post(sent.url(), {
      headers,
      data: JSON.stringify([raw ?? { ...input, ...change }]),
    });
    return r.text();
  };
  const xp = async () => {
    const { data } = await admin.from("xp_events").select("amount").eq("user_id", student.id);
    return data!.reduce((sum, e) => sum + e.amount, 0);
  };
  expect(await xp()).toBe(10);

  const wrong = { answer: { choice: (rightIndex(row, q.id) + 1) % 4 } };
  expect(
    await Promise.all([call({}), call({}), call(wrong)]).then((all) =>
      all.every((t) => t.includes('"correct":true')),
    ),
  ).toBe(true);
  expect(await xp()).toBe(10);
  const { count } = await admin
    .from("attempts")
    .select("*", { count: "exact", head: true })
    .eq("session_id", session);
  expect(count).toBe(1);

  const other = await makeUser("other");
  const { data: theirs } = await admin
    .from("activity_sessions")
    .insert({
      user_id: other.id,
      kind: "topic_quiz",
      ref: "sample-course.u1.1-1-salt-towns",
      item_ids: ["sample-course.u1.q0001"],
      choice_orders: { "sample-course.u1.q0001": "DABC" },
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    })
    .select("id")
    .single();
  const forged: [string, string][] = [
    [
      "another student's quiz",
      await call({ session: theirs!.id, question: "sample-course.u1.q0001", answer: { choice: 0 } }),
    ],
    ["a made-up quiz", await call({ session: crypto.randomUUID() })],
    ["an id that isn't one", await call({ session: "x' or 1=1" })],
    ["a question from another quiz", await call({ question: "sample-course.u1.q0001" })],
    ["a question that doesn't exist", await call({ question: "sample-course.u1.nope" })],
    ["a choice off the list", await call({ question: row.item_ids.at(-1), answer: { choice: 9 } })],
    ["two answers at once", await call({ question: row.item_ids.at(-1), answer: { choice: 1, value: "1" } })],
    ["junk", await call({}, "junk")],
  ];
  for (const [what, reply] of forged) {
    expect(reply, what).toContain('"error":');
    expect(reply, what).not.toMatch(/ZQX-ANSWER-CANARY|"explanations"/);
  }
  const { data: touched } = await admin.from("attempts").select("id").eq("session_id", theirs!.id);
  expect(touched).toEqual([]);
  await page.goto(`${U1}?session=${theirs!.id}`);
  await expect(page.getByText("We couldn't find that quiz.")).toBeVisible();
  await page.goto(`${U1}?session=not-a-session`);
  await expect(page.getByText("We couldn't find that quiz.")).toBeVisible();
  await page.getByRole("link", { name: "Start a new quiz" }).click();
  await expect(page.getByRole("heading", { name: "Topic quizzes" })).toBeVisible();
  await removeUser(other);
});

test("an expired quiz and a removed question explain themselves", async ({ page, student }) => {
  const add = async (fields: object) => {
    const { data, error } = await admin
      .from("activity_sessions")
      .insert({
        user_id: student.id,
        kind: "topic_quiz",
        ref: "sample-course.u1.1-1-salt-towns",
        item_ids: ["sample-course.u1.q0001", "sample-course.u1.gone", "sample-course.u1.q0002"],
        choice_orders: {},
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        ...fields,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    return data!.id as string;
  };
  // A question that has left the site is skipped, and the rest can still be finished.
  await page.goto(`${U1}?session=${await add({})}`);
  await expect(page.getByText("1 of 2")).toBeVisible();
  for (const key of ["4", "3"]) {
    await page.keyboard.press(key);
    await page.keyboard.press("Enter");
    await expect(page.getByText(/^Correct/)).toBeVisible();
    await page.keyboard.press("ArrowRight");
  }
  await expect(page.getByRole("heading", { name: "2 of 2" })).toBeVisible();

  await page.goto(`${U1}?session=${await add({ item_ids: ["sample-course.u1.gone"] })}`);
  await expect(page.getByText(/updated the questions/)).toBeVisible();

  await page.goto(`${U1}?session=${await add({ expires_at: new Date(Date.now() - 1000).toISOString() })}`);
  await expect(page.getByText(/open for more than a day/)).toBeVisible();
  await page.getByRole("link", { name: "Start a new quiz" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();

  // It closes while the tab is open.
  const session = await begin(page, `${U1}?topic=1-1-salt-towns`);
  await admin
    .from("activity_sessions")
    .update({ expires_at: new Date(0).toISOString() })
    .eq("id", session);
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/open for more than a day/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Start a new quiz" })).toBeVisible();
});

test("an answer given offline saves when the connection returns", async ({ page, context, student }) => {
  const session = await begin(page, `${U2}?topic=2-3-brine-balance`);
  const row = await rowOf(session);
  const q = await current(page, row);
  await context.setOffline(true);
  if (q.kind === "mcq") await page.keyboard.press("1");
  else await page.getByRole("textbox").fill("2");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Waiting for a connection" })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/^(Correct|Not quite)/)).toBeVisible();
  const { data } = await admin.from("attempts").select("id").eq("user_id", student.id);
  expect(data).toHaveLength(1);
});

test("mistakes leave the list only after a later quiz gets them right", async ({ page, student }) => {
  const row = await rowOf(await begin(page, `${U1}?topic=1-1-salt-towns`));
  const missed = await answerByKey(page, row, false);
  await page.goto("/review");
  await expect(page.getByText("1 question to fix")).toBeVisible();
  await expect(page.getByText(plain(missed.prompt))).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Show mistakes from").selectOption("unit:sample-course.u1");
  await expect(page).toHaveURL(/unit=sample-course\.u1/);
  await page.getByRole("link", { name: "Fix 1" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/review\?session=/);
  const fix = await rowOf(new URL(page.url()).searchParams.get("session")!);
  expect(fix.item_ids).toEqual([missed.id]);
  await answerByKey(page, fix, true);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("All of them are off your review list.")).toBeVisible();
  await page.getByRole("link", { name: "Back to review" }).click();
  await expect(page.getByText("No mistakes yet.")).toBeVisible();
  const { data } = await admin.from("topic_mastery").select("level").eq("user_id", student.id);
  expect(data).toEqual([]);
});

test("the unit test and course challenge cover their topics", async ({ page, student }) => {
  await page.goto(U1);
  await expectAccessible(page);
  await page.getByRole("link", { name: "Take the test" }).click();
  await page.getByLabel("Show a timer").check();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d$/);
  const test = await rowOf(new URL(page.url()).searchParams.get("session")!);
  expect(test.item_ids).toHaveLength(15);
  expect(new Set(test.item_ids.map((id) => questions.get(id)!.topicId)).size).toBe(4);

  const challenge = await rowOf(await begin(page, "/c/sample-course/challenge"));
  expect(challenge.item_ids).toHaveLength(30);
  expect(new Set(challenge.item_ids.map((id) => id.split(".")[1]))).toEqual(new Set(["u1", "u2"]));
  expect(student.id).toBeTruthy();
});

test("a card rated in one browser is scheduled in another", async ({ page, browser, student }) => {
  await page.goto(`${U1}/flashcards`);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText(/^1 of \d+$/)).toBeVisible();
  const before = await page.getByText(/^1 of \d+$/).textContent();
  await page.keyboard.press("3");
  await expect(page.getByText(before!)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: /^Again ?10m$/ })).toBeVisible();
  await expectAccessible(page);
  const saved = page.waitForResponse(isAction);
  await page.keyboard.press("3");
  await saved;
  await expect(page.getByText(/^2 of \d+$/)).toBeVisible();
  await expect
    .poll(async () => {
      const { data } = await admin.from("card_state").select("reps, state").eq("user_id", student.id);
      return data;
    })
    .toEqual([{ reps: 1, state: 2 }]);

  const second = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const there = await second.newPage();
  await signInAs(there, student);
  await there.goto(U1);
  const total = Number(before!.split(" ")[2]);
  await expect(there.getByText(`Due now: 0, new: ${total - 1}`)).toBeVisible();
  await there.goto(`${U1}/flashcards`);
  await expect(there.getByText(`0 due and ${total - 1} new.`)).toBeVisible();

  // Once it's due, it shows up on Review.
  await admin
    .from("card_state")
    .update({ due: new Date(Date.now() - 60_000).toISOString() })
    .eq("user_id", student.id);
  await there.goto("/review");
  await there.getByRole("link", { name: "Study" }).click();
  await there.getByRole("button", { name: "Start" }).click();
  await there.keyboard.press("Space");
  await there.keyboard.press("4");
  await expect(there.getByRole("heading", { name: "1 card scheduled for later" })).toBeVisible();
  await expect
    .poll(async () => {
      const { data } = await admin.from("daily_activity").select("card_reviews").eq("user_id", student.id);
      return data;
    })
    .toEqual([{ card_reviews: 2 }]);
  await second.close();
});

test("flashcard filters narrow the deck", async ({ page, student }) => {
  await page.goto(`${U1}/flashcards`);
  const count = async () => Number((await page.getByText(/card.*about/).textContent())!.split(" ")[0]);
  const all = await count();
  await page.getByRole("combobox").selectOption({ index: 1 });
  const one = await count();
  expect(one).toBeLessThan(all);
  await page.getByLabel("Must-know only").check();
  expect(await count()).toBeLessThanOrEqual(one);
  await page.getByLabel("Definition").check();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("button", { name: "Show the other side" })).toBeVisible();
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  expect(student.id).toBeTruthy();
});
