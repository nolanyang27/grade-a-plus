import type { Page, Response } from "@playwright/test";
import type { Question } from "@/lib/content/types";
import sample from "../support/sample";
import school from "../support/school";
import { admin, expect, expectAccessible, signInAs, test } from "../support/e2e";
import { DAY_LIMIT, SLOW_DOWN } from "@/lib/messages";
import { setCount, spend } from "../support/account";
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
    while (!(await page.getByRole("button", { name: /^Save 1 of/ }).evaluate((b) => b.matches(":focus"))))
      await page.keyboard.press("Tab");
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
    await page.keyboard.press(i % 2 ? "Enter" : "ArrowRight");
  }
  // The written answer isn't part of the score: 4 of 5 graded questions.
  await expect(page.getByRole("heading", { name: "4 of 5" })).toBeVisible();
  await expect(page.getByText("Up to Learning")).toBeVisible();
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
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("heading", { name: "2 of 2" })).toBeVisible();

  await page.goto(`${U1}?session=${await add({ item_ids: ["sample-course.u1.gone"] })}`);
  await expect(page.getByText(/updated the questions.*Start a new quiz/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Start a new quiz" })).toBeVisible();

  const past = new Date(Date.now() - 1000).toISOString();
  await page.goto(`${U1}?session=${await add({ expires_at: past })}`);
  await expect(page.getByText(/closed after a day, before you answered anything/)).toBeVisible();
  await page.getByRole("link", { name: "Start a new quiz" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("a quiz that closes partway shows what was answered and changes no levels", async ({
  page,
  student,
}) => {
  const session = await begin(page, `${U1}?topic=1-3-lantern-strike`);
  const row = await rowOf(session);
  const missed = await answerByKey(page, row, false);
  await page.keyboard.press("ArrowRight");
  await answerByKey(page, row, true);
  await page.keyboard.press("ArrowRight");
  await admin
    .from("activity_sessions")
    .update({ expires_at: new Date(0).toISOString() })
    .eq("id", session);

  // It closes while the tab is open.
  const q = await current(page, row);
  if (q.kind === "mcq") await page.keyboard.press("1");
  else await page.getByRole("textbox").fill("2");
  await page.keyboard.press("Enter");
  await expect(page.getByText("This quiz closed after a day.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Start a new quiz" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit" })).toHaveCount(0);
  await page.getByRole("button", { name: "See what you answered" }).click();

  await expect(
    page.getByText(
      "This quiz closed after a day. You answered 2 of 6. Your level changes only when you finish every question.",
    ),
  ).toBeVisible();
  await expect(page.getByText("1 of 2 graded answers were right.")).toBeVisible();
  await expectAccessible(page);
  await page.getByText(plain(missed.prompt)).click();
  await expect(page.getByText(/Why not|Your answer/).first()).toBeVisible();
  const { data } = await admin.from("topic_mastery").select("level").eq("user_id", student.id);
  expect(data).toEqual([]);
  expect((await rowOf(session)).finished_at).toBeNull();
  await page.getByRole("link", { name: "Start a new quiz" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

const FRQ = ["sample-course.u1.qf1", "sample-course.u2.qf1"];
async function addQuiz(student: { id: string }, item_ids: string[], fields: object = {}) {
  const { data, error } = await admin
    .from("activity_sessions")
    .insert({
      user_id: student.id,
      kind: "course_challenge",
      ref: "sample-course",
      item_ids,
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      ...fields,
    })
    .select("id")
    .single();
  expect(error).toBeNull();
  return data!.id as string;
}
const stored = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

test("scoring a written answer takes the button, and the last arrow key doesn't finish", async ({
  page,
  student,
}) => {
  const session = await addQuiz(student, [FRQ[0]!]);
  await page.goto(`/c/sample-course/challenge?session=${session}`);
  await page.getByRole("textbox").fill("They bargained together.");
  await page.getByRole("button", { name: "See the scoring guide" }).click();
  const save = page.getByRole("button", { name: /^Save/ });
  await expect(save).toHaveText("Save 0 of 3 points");
  // Focus lands on the instructions first. Enter there must not save a zero either.
  await page.keyboard.press("Enter");
  const box = page.getByRole("checkbox").first();
  await box.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(box).toBeChecked();
  await expect(save).toHaveText("Save 1 of 3 points");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  const attempts = () => admin.from("attempts").select("id").eq("session_id", session);
  expect((await attempts()).data).toEqual([]);
  await save.click();
  await expect(page.getByText("You gave yourself 1 of 3 points.")).toBeVisible();
  expect((await attempts()).data).toHaveLength(1);

  await expect(page.getByRole("button", { name: "See results" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  expect((await rowOf(session)).finished_at).toBeNull();
  await expect(page.getByRole("img", { name: "Point earned" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
});

test("a written answer survives a refresh and a closed tab, then leaves the browser", async ({
  page,
  context,
  student,
}) => {
  const session = await addQuiz(student, FRQ);
  const address = `/c/sample-course/challenge?session=${session}`;
  await page.goto(address);
  const text = "Crews stopped lighting the lanterns, so ships couldn't land.";
  await page.getByRole("textbox").fill(text);
  await page.reload();
  await expect(page.getByRole("textbox")).toHaveValue(text);
  await page.close();
  const again = await context.newPage();
  await again.goto(address);
  await expect(again.getByRole("textbox")).toHaveValue(text);
  expect(await stored(again)).toContain(text);

  await again.getByRole("button", { name: "See the scoring guide" }).click();
  await expect(again.getByText("Check off each point")).toBeVisible();
  expect(await stored(again)).not.toContain(text);
  await again.getByRole("button", { name: /^Save/ }).click();
  await expect(again.getByText("You gave yourself 0 of 3 points.")).toBeVisible();
  await again.keyboard.press("ArrowRight");
  await expect(again.getByText("2 of 2")).toBeVisible();
  await expect(again.getByRole("textbox")).toHaveValue("");

  // Nothing stays behind once the quiz is closed.
  await again.getByRole("textbox").fill("Grind it into powder.");
  expect(await stored(again)).toContain("powder");
  await admin
    .from("activity_sessions")
    .update({ expires_at: new Date(0).toISOString() })
    .eq("id", session);
  await again.reload();
  await expect(again.getByText(/You answered 1 of 2/)).toBeVisible();
  await expect.poll(() => stored(again)).not.toContain("powder");
});

test("two written answers handed in at once are both kept", async ({ page, student }) => {
  await page.goto(`/c/sample-course/challenge?session=${await addQuiz(student, FRQ)}`);
  const request = page.waitForRequest((r) => !!r.headers()["next-action"]);
  await page.getByRole("textbox").fill("First");
  await page.getByRole("button", { name: "See the scoring guide" }).click();
  const sent = await request;
  const { cookie: _, "content-length": __, ...headers } = sent.headers();
  const sessions = await Promise.all(Array.from({ length: 6 }, () => addQuiz(student, FRQ)));
  await Promise.all(
    sessions.flatMap((session) =>
      FRQ.map((question) =>
        page.request.post(sent.url(), {
          headers,
          data: JSON.stringify([{ session, question, answer: { text: `Answer to ${question}` } }]),
        }),
      ),
    ),
  );
  for (const session of sessions) {
    const { drafts } = (await rowOf(session)).result as { drafts: Record<string, string> };
    expect(drafts).toEqual(Object.fromEntries(FRQ.map((q) => [q, `Answer to ${q}`])));
  }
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
  await page.goto("/review?unit=sample-course.u2");
  await expect(page.getByText("No mistakes left here.")).toBeVisible();
  await page.getByRole("link", { name: "Show all mistakes" }).click();
  await expect(page.getByText("1 question to fix")).toBeVisible();
  await page.getByLabel("Show mistakes from").selectOption("unit:sample-course.u1");
  await expect(page).toHaveURL(/unit=sample-course\.u1/);
  await page.getByRole("link", { name: "Fix 1" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/review\?session=/);
  const fix = await rowOf(new URL(page.url()).searchParams.get("session")!);
  expect(fix.item_ids).toEqual([missed.id]);
  await answerByKey(page, fix, true);
  await page.keyboard.press("Enter");
  await expect(page.getByText("All of them are off your review list.")).toBeVisible();
  await page.getByRole("link", { name: "Back to review" }).click();
  await expect(page.getByText("No mistakes yet.")).toBeVisible();
  const { data } = await admin.from("topic_mastery").select("level").eq("user_id", student.id);
  expect(data).toEqual([]);
});

/** Unit 1's questions, without the written one. */
const graded = sample.units[0]!.questions.filter((q) => q.kind === "mcq").map((q) => q.id);

test("a 15-question test from before still opens, finishes, and makes the next one 25", async ({
  page,
  student,
}) => {
  const old = graded.slice(0, 15);
  const session = await addQuiz(student, old, {
    kind: "unit_test",
    ref: "sample-course.u1",
    course_id: "sample-course",
    unit_id: "sample-course.u1",
    choice_orders: Object.fromEntries(old.map((id) => [id, "ABCD"])),
  });
  const { error } = await admin.from("attempts").insert(
    old.slice(0, 14).map((id) => ({
      user_id: student.id,
      session_id: session,
      question_id: id,
      topic_id: questions.get(id)!.topicId,
      correct: true,
      response: { choice: questions.get(id)!.answer },
    })),
  );
  expect(error).toBeNull();
  // Started isn't finished.
  await page.goto(U1);
  await expect(page.getByText("30 questions", { exact: true })).toBeVisible();

  await page.goto(`${U1}?session=${session}`);
  await expect(page.getByText("15 of 15")).toBeVisible();
  await answerByKey(page, await rowOf(session), true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "15 of 15" })).toBeVisible();

  await page.getByRole("link", { name: "Back to unit" }).click();
  await expect(page.getByText("25 questions", { exact: true })).toBeVisible();
  const next = await rowOf(await begin(page, `${U1}?start=test`));
  await expect(page.getByText("1 of 25")).toBeVisible();
  expect(new Set(next.item_ids).size).toBe(25);
  for (const id of graded.slice(15).filter((id) => questions.get(id)!.difficulty > 1))
    expect(next.item_ids).toContain(id);
});

test("one miss on a topic of four still masters it, and the miss goes to the mistakes bank", async ({
  page,
  student,
}) => {
  const of = (topic: string, n: number) =>
    graded.filter((id) => questions.get(id)!.topicId.endsWith(topic)).slice(0, n);
  const [three, four] = [of("1-1-salt-towns", 3), of("1-2-river-compact", 4)];
  const ids = [...three, ...four];
  const add = () =>
    addQuiz(student, ids, {
      kind: "unit_test",
      ref: "sample-course.u1",
      choice_orders: Object.fromEntries(ids.map((id) => [id, "ABCD"])),
    });
  await admin.from("topic_mastery").insert(
    [three, four].map(([id]) => ({
      user_id: student.id,
      topic_id: questions.get(id!)!.topicId,
      unit_id: "sample-course.u1",
      course_id: "sample-course",
      level: "proficient",
    })),
  );
  const levelOf = async () => {
    const { data } = await admin.from("topic_mastery").select("topic_id, level").eq("user_id", student.id);
    return Object.fromEntries(data!.map((m) => [m.topic_id.split(".")[2], m.level]));
  };

  await page.goto(`${U1}?start=test`);
  const session = await add();
  await page.goto(`${U1}?session=${session}`);
  const row = await rowOf(session);
  const missed = [three[0]!, four[0]!];
  for (const [i, id] of ids.entries()) {
    await expect(page.getByText(`${i + 1} of 7`)).toBeVisible();
    await answerByKey(page, row, !missed.includes(id));
    if (i < 6) await page.keyboard.press("ArrowRight");
  }
  const finish = page.waitForRequest((r) => !!r.headers()["next-action"]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "5 of 7" })).toBeVisible();
  await expect(page.getByText("Up to Mastered")).toBeVisible();
  await expect(page.getByText("Down to Learning")).toBeVisible();
  const after = { "1-1-salt-towns": "familiar", "1-2-river-compact": "mastered" };
  expect(await levelOf()).toEqual(after);
  const { data } = await admin.from("mistakes").select("question_id").eq("user_id", student.id);
  expect(data!.map((m) => m.question_id).sort()).toEqual([...missed].sort());

  // A test with unanswered questions can't be finished, so skipping never counts as a miss that's allowed.
  const unfinished = await add();
  const sent = await finish;
  const { cookie: _, "content-length": __, ...headers } = sent.headers();
  const reply = await page.request.post(sent.url(), { headers, data: JSON.stringify([unfinished]) });
  expect(await reply.text()).toContain("Answer every question first.");
  expect((await rowOf(unfinished)).finished_at).toBeNull();
  expect(await levelOf()).toEqual(after);
});

test("the unit test and course challenge cover their topics", async ({ page, student }) => {
  await page.goto(U1);
  await expectAccessible(page);
  await expect(page.getByText("30 questions", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Take the test" }).click();
  await expect(page.getByText("30 questions", { exact: true })).toBeVisible();
  await page.getByLabel("Show a timer").check();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d$/);
  const test = await rowOf(new URL(page.url()).searchParams.get("session")!);
  expect(new Set(test.item_ids).size).toBe(30);
  expect(new Set(test.item_ids.map((id) => questions.get(id)!.topicId)).size).toBe(4);
  // Easy questions only fill the gap, so every harder one is there.
  for (const id of graded.filter((id) => questions.get(id)!.difficulty > 1))
    expect(test.item_ids).toContain(id);

  await page.goto("/c/sample-course");
  await expect(page.getByText("30 questions across every unit")).toBeVisible();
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

  // Once it's due, it shows up on Review, as long as the course is still on the student's list.
  await admin
    .from("card_state")
    .update({ due: new Date(Date.now() - 60_000).toISOString() })
    .eq("user_id", student.id);
  await there.goto("/review");
  await expect(there.getByText("None right now")).toBeVisible();
  await there.goto("/review?start=cards");
  await expect(there.getByText("No flashcards are due right now.")).toBeVisible();
  await admin.from("enrollments").insert({ user_id: student.id, course_id: "sample-course" });
  await there.goto("/review");
  await there.getByRole("link", { name: "Study" }).click();
  await there.getByRole("button", { name: "Start" }).click();
  await there.keyboard.press("Space");
  await there.keyboard.press("4");
  await expect(there.getByRole("heading", { name: "1 card scheduled for later" })).toBeVisible();
  // Saving the last card refreshes the page, and nothing is due anymore. The summary has to stay.
  await there.waitForLoadState("networkidle");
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

test("starred cards: on both sides, saved, and their own deck", async ({ page, student }) => {
  const stars = async () =>
    (await admin.from("stars").select("kind, item_id, unit_id, course_id").eq("user_id", student.id)).data!;
  const star = page.getByRole("button", { name: "Star", exact: true });
  await page.goto(`${U1}/flashcards`);
  await page.getByLabel("Starred").check();
  await expect(page.getByText("No cards match.")).toBeVisible();
  await page.getByLabel("Starred").uncheck();
  await page.getByRole("button", { name: "Start" }).click();

  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Show the other side" })).toBeVisible();
  await expectAccessible(page);
  await expect.poll(stars).toHaveLength(1);
  const [saved] = await stars();
  expect(saved).toMatchObject({ unit_id: "sample-course.u1", course_id: "sample-course" });

  // The same star on the back. Off, then on again with the keyboard.
  await page.getByRole("button", { name: "Show the other side" }).click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await star.click();
  await expect.poll(stars).toHaveLength(0);
  await star.press("Space");
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect.poll(stars).toEqual([saved]);

  // Rated, so it isn't due for days. It's still in the starred deck.
  await page.keyboard.press("3");
  await expect(page.getByText(/^2 of \d+$/)).toBeVisible();
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(async () => (await admin.from("card_state").select("reps").eq("user_id", student.id)).data)
    .toEqual([{ reps: 1 }]);
  await page.goto(`${U1}/flashcards`);
  await page.getByLabel("Starred").check();
  await expect(page.getByText("1 card, about 1 minute")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("1 of 1")).toBeVisible();
  await expect(star).toHaveAttribute("aria-pressed", "true");

  // A star that doesn't save goes back to how it was.
  await page.route("**/flashcards*", (route) =>
    route.request().headers()["next-action"] ? route.fulfill({ status: 500, body: "" }) : route.continue(),
  );
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  expect(await stars()).toEqual([saved]);
});

/** Rates every card left in the sitting, and stops early if the screen changes. */
async function rateAll(page: Page, most: number) {
  let rated = 0;
  while (rated < most && (await page.getByRole("button", { name: "Show the other side" }).isVisible())) {
    await page.keyboard.press("Space");
    await page.keyboard.press("3");
    rated++;
  }
  return rated;
}

test("a removed card is skipped, a lost request is retried, and nothing loops", async ({ page, student }) => {
  await page.goto(`${U1}/flashcards`);
  await page.getByRole("button", { name: "Start" }).click();
  const total = Number((await page.getByText(/^1 of \d+$/).textContent())!.split(" ")[2]);
  expect(total).toBeGreaterThan(3);
  const order: string[] = [];
  let dropped = 0;
  await page.route("**/flashcards*", async (route) => {
    const body = route.request().postData();
    if (!route.request().headers()["next-action"] || !body) return route.continue();
    const [input] = JSON.parse(body) as [{ card: string }];
    if (!order.includes(input.card)) order.push(input.card);
    const place = order.indexOf(input.card);
    // The first card was removed from the site during the sitting.
    if (place === 0)
      return route.continue({ postData: JSON.stringify([{ ...input, card: "sample-course.u1.gone" }]) });
    // The second one's request is lost once. The third one always fails on the server.
    if (place === 1 && !dropped++) return route.abort();
    if (place === 2) return route.fulfill({ status: 500, body: "" });
    return route.continue();
  });
  expect(await rateAll(page, total * 2)).toBe(total);
  await expect(page.getByText("1 card didn't save, so you'll see it again next time.")).toBeVisible();
  await expect(page.getByRole("heading", { name: `${total - 2} cards scheduled for later` })).toBeVisible();
  expect(dropped).toBeGreaterThan(1);
  const { data } = await admin.from("card_state").select("card_id, reps").eq("user_id", student.id);
  expect(data!.map((c) => c.card_id).sort()).toEqual(order.filter((_, i) => i !== 0 && i !== 2).sort());
  expect(data!.every((c) => c.reps === 1)).toBe(true);
});

test("signing out in another tab stops the cards and the quiz, and offers sign-in", async ({
  page,
  context,
  student,
}) => {
  await page.goto(`${U1}/flashcards`);
  await page.getByRole("button", { name: "Start" }).click();
  const saved = page.waitForResponse(isAction);
  await rateAll(page, 1);
  await saved;
  const cookies = await context.cookies();
  await context.clearCookies();
  await page.keyboard.press("Space");
  await page.keyboard.press("3");
  await expect(page.getByRole("heading", { name: "You're signed out" })).toBeVisible();
  await expect(page.getByText(/1 card saved/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    `/sign-in?next=${encodeURIComponent(`${U1}/flashcards`)}`,
  );
  const { data } = await admin.from("card_state").select("reps").eq("user_id", student.id);
  expect(data).toEqual([{ reps: 1 }]);

  // The same thing in a quiz keeps the written answer for when they're back.
  await context.addCookies(cookies);
  const address = `/c/sample-course/challenge?session=${await addQuiz(student, FRQ)}`;
  await page.goto(address);
  await page.getByRole("textbox").fill("Lanterns went dark.");
  await context.clearCookies();
  await page.getByRole("button", { name: "See the scoring guide" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    `/sign-in?next=${encodeURIComponent(address)}`,
  );
  await context.addCookies(cookies);
  await page.goto(address);
  await expect(page.getByRole("textbox")).toHaveValue("Lanterns went dark.");
});

test("a starred question shows up in Review, and can be practiced", async ({ page, student }) => {
  const session = await begin(page, `${U1}?topic=1-1-salt-towns`);
  const star = page.getByRole("button", { name: "Star", exact: true });
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  const stars = () => admin.from("stars").select("kind, item_id").eq("user_id", student.id);
  const row = await rowOf(session);
  await expect
    .poll(async () => (await stars()).data)
    .toEqual([{ kind: "question", item_id: row.item_ids[0] }]);

  await page.goto("/review");
  await expect(page.getByText("0 flashcards, 1 question")).toBeVisible();
  await expect(page.getByText(plain(questions.get(row.item_ids[0]!)!.prompt))).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Practice questions" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/review\?session=/);
  await expect(page.getByText("1 of 1")).toBeVisible();
  await star.click();
  await expect.poll(async () => (await stars()).data).toEqual([]);
});

const masterUnit = async (user: { id: string }) => {
  const unit = sample.units[0]!;
  const { error } = await admin.from("topic_mastery").insert(
    unit.topics.map((t) => ({
      user_id: user.id,
      topic_id: t.id,
      unit_id: unit.id,
      course_id: "sample-course",
      level: "mastered",
    })),
  );
  expect(error).toBeNull();
};

test("ultra hard opens once every topic is Mastered, and hands itself in when time runs out", async ({
  page,
  student,
}) => {
  await page.goto(U1);
  await expect(page.getByText("Opens when every topic is Mastered")).toBeVisible();
  await page.goto(`${U1}?start=ultra`);
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);

  await masterUnit(student);
  await page.goto(U1);
  await page.getByRole("link", { name: "Try it" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("timer", { name: "Time left" })).toBeVisible();
  const session = new URL(page.url()).searchParams.get("session")!;
  const row = await rowOf(session);
  await answerByKey(page, row, true);
  await expect(page.getByText(/^Correct\. \+25 XP/)).toBeVisible();

  const soon = new Date(Date.now() + 3000).toISOString();
  await admin.from("activity_sessions").update({ expires_at: soon }).eq("id", session);
  await page.reload();
  await expect(page.getByText(/^Time ran out with \d+ questions? left\.$/)).toBeVisible({ timeout: 15_000 });
  await expectAccessible(page);
  expect((await rowOf(session)).finished_at).not.toBeNull();
  const { data } = await admin.from("topic_mastery").select("level").eq("user_id", student.id);
  expect(new Set(data!.map((m) => m.level))).toEqual(new Set(["mastered"]));
  await page.getByRole("link", { name: "Back to unit" }).click();
  await expect(page.getByText(/Best: 1 of \d+/)).toBeVisible();
});

test("starting quizzes has a limit for the minute and for the day", async ({ page, student }) => {
  test.setTimeout(60_000);
  const saved = async () =>
    (await admin.from("activity_sessions").select("id").eq("user_id", student.id)).data!.length;
  const start = page.getByRole("button", { name: "Start" });
  await page.goto(`${U1}?start=test`);
  await expect(start).toBeVisible();
  await setCount("quizDay", student.id, 200, 86_400);
  await start.click();
  await expect(page.getByText(DAY_LIMIT)).toBeVisible();
  await spend("quizStart", student.id, 20, 60);
  await start.click();
  await expect(page.getByText(SLOW_DOWN)).toBeVisible();
  expect(await saved()).toBe(0);
});

test("the weekly challenge is one try, and the dashboard keeps the score", async ({ page, student }) => {
  await admin.from("enrollments").insert({ user_id: student.id, course_id: "sample-course" });
  await page.goto("/");
  const weekly = page.getByRole("region", { name: "Weekly challenge" });
  await expect(weekly).toContainText("10 questions, 20 XP each");
  const sections = await page.locator("main h2").allTextContents();
  expect(sections.indexOf("My courses")).toBeLessThan(sections.indexOf("Weekly challenge"));
  await weekly.getByRole("link").click();
  await expect(page.getByText("One try, and one course a week. New questions Monday.")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("1 of 10")).toBeVisible();
  const url = page.url();
  // Coming back opens the same one.
  await page.goto("/c/sample-course/weekly");
  await expect(page).toHaveURL(url);
  const row = await rowOf(new URL(url).searchParams.get("session")!);
  await page.goto("/");
  await expect(weekly).toContainText("Not finished");
  await page.goto(url);
  for (let i = 0; i < 10; i++) {
    await expect(page.getByText(`${i + 1} of 10`)).toBeVisible();
    await answerByKey(page, row, true);
    await page.getByRole("button", { name: i === 9 ? "See results" : "Next" }).click();
  }
  await expect(page.getByRole("heading", { name: "10 of 10" })).toBeVisible();
  await expect(page.getByRole("link", { name: /again|new quiz/i })).toHaveCount(0);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(weekly).toContainText("10 of 10");
  await expect(page.getByText("1 day off left")).toBeVisible();
});

test("students pick one course's weekly challenge", async ({ page, student }) => {
  await admin.from("enrollments").insert([
    { user_id: student.id, course_id: "sample-course" },
    { user_id: student.id, course_id: "apush" },
  ]);
  await page.goto("/");
  const weekly = page.getByRole("region", { name: "Weekly challenge" });
  await expect(weekly).toContainText(/Pick one · \d+ days? left/);
  await expect(weekly.getByRole("link")).toHaveCount(2);
  await page.goto("/c/sample-course/weekly");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("1 of 10")).toBeVisible();
  await page.goto("/");
  await expect(weekly.getByRole("link")).toHaveCount(1);
  await expect(weekly).not.toContainText("Pick one");
  // The other course says which one they picked, and won't start another.
  await page.goto("/c/apush/weekly");
  await expect(page.getByText(/You picked the .+ challenge this week/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
  const tries = await admin
    .from("activity_sessions")
    .select("ref")
    .eq("user_id", student.id)
    .eq("kind", "weekly");
  expect(tries.data!.map((t) => t.ref.split(":")[0])).toEqual(["sample-course"]);
});

test("the question of the day is answered once on the dashboard", async ({ page, student }) => {
  // Nothing practiced yet, so it comes from the school's questions, not the course.
  await admin.from("enrollments").insert({ user_id: student.id, course_id: "sample-course" });
  await page.goto("/");
  const daily = page.getByRole("region", { name: "Question of the day" });
  await expect(daily).toContainText("20 XP");
  await expect(daily).toContainText(school.name);
  await expect(daily.getByRole("button", { name: "Submit" })).toBeDisabled();
  await expectAccessible(page);

  const asked = plain(await daily.locator("#daily-prompt").textContent());
  const q = school.questions.find((q) => plain(q.prompt) === asked)!;
  expect(q).toBeDefined();
  const right = plain(q.choices!.find((c) => c.id === q.answer)!.text);
  // The page never holds an explanation before they answer.
  expect(await page.content()).not.toContain(plain(q.choices![0]!.explanation));
  await daily.locator("label").filter({ hasText: right }).click();
  await daily.getByRole("button", { name: "Submit" }).click();
  await expect(daily).toContainText("Correct. +20 XP");
  await expect(daily).toContainText("New tomorrow");
  await expect(daily).toContainText(/Why [A-D]: /);
  await expect(page.getByText("1 day off left")).toBeVisible();
  // A school question belongs to no topic, so there's no topic to link to.
  await expect(daily.getByRole("link", { name: /From topic/ })).toHaveCount(0);

  // Coming back shows how it went, folded, and there's no second try.
  await page.reload();
  await expect(daily).toContainText("Correct. +20 XP");
  await expect(daily.getByRole("radio")).toHaveCount(0);
  await expect(daily.getByText(/Why [A-D]: /)).toBeHidden();
  await daily.getByText("Explanation").click();
  await expect(daily.getByText(/Why [A-D]: /)).toBeVisible();
  await expectAccessible(page);
  const { data } = await admin
    .from("activity_sessions")
    .select("finished_at, score")
    .eq("user_id", student.id)
    .eq("kind", "daily");
  expect(data).toHaveLength(1);
  expect(data![0]).toMatchObject({ score: 1, finished_at: expect.any(String) });
});

test("the question of the day draws on units the student has practiced", async ({ page, student }) => {
  await admin.from("enrollments").insert({ user_id: student.id, course_id: "sample-course" });
  const unit = sample.units[0]!;
  await admin.from("topic_mastery").insert({
    user_id: student.id,
    topic_id: unit.topics[0]!.id,
    unit_id: unit.id,
    course_id: sample.id,
    level: "familiar",
  });
  await page.goto("/");
  const daily = page.getByRole("region", { name: "Question of the day" });
  const asked = plain(await daily.locator("#daily-prompt").textContent());
  // The course and the school take turns by day, so either can come up. Never a unit they haven't practiced.
  const fromUnit = unit.questions.some((q) => plain(q.prompt) === asked);
  const fromSchool = school.questions.some((q) => plain(q.prompt) === asked);
  expect(fromUnit || fromSchool).toBe(true);
  await expect(daily).toContainText(fromUnit ? sample.title : school.name);
});
