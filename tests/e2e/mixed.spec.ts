import type { Page } from "@playwright/test";
import type { Question } from "@/lib/content/types";
import sample from "../support/sample";
import { admin, expect, expectAccessible, test } from "../support/e2e";

const COURSE = "/c/sample-course";
const questions = new Map<string, Question>(sample.units.flatMap((u) => u.questions).map((q) => [q.id, q]));
const topics = sample.units.flatMap((u) => u.topics.map((t) => ({ id: t.id, unit: u.id, title: t.title })));
const plain = (value: unknown): string =>
  typeof value === "string" ? value : (value as unknown[]).filter((p) => typeof p === "string").join("");

type Level = "attempted" | "familiar" | "proficient" | "mastered";
async function practiced(student: { id: string }, levels: Level[]) {
  const { error } = await admin.from("topic_mastery").insert(
    levels.map((level, i) => ({
      user_id: student.id,
      topic_id: topics[i]!.id,
      unit_id: topics[i]!.unit,
      course_id: "sample-course",
      level,
    })),
  );
  expect(error).toBeNull();
}
async function begin(page: Page) {
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/\/mixed\?session=/);
  await expect(page.locator("#prompt")).toBeVisible();
  const session = new URL(page.url()).searchParams.get("session")!;
  const { data } = await admin.from("activity_sessions").select("*").eq("id", session).single();
  return data as { item_ids: string[]; choice_orders: Record<string, string>; kind: string; ref: string };
}
async function answer(page: Page, row: Awaited<ReturnType<typeof begin>>, i: number, right: boolean) {
  await expect(page.getByText(`${i + 1} of ${row.item_ids.length}`)).toBeVisible();
  const q = questions.get(row.item_ids[i]!)!;
  if (q.kind === "mcq") {
    const at = row.choice_orders[q.id]!.indexOf(q.answer!);
    await page
      .getByRole("radio")
      .nth(right ? at : (at + 1) % 4)
      .check({ force: true });
  } else await page.getByRole("textbox").fill(right ? String(q.numeric!.value) : "987654");
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(right ? /^Correct/ : /^Not quite/)).toBeVisible();
  return q;
}
const xpOf = async (student: { id: string }) => {
  const { data } = await admin.from("xp_events").select("amount").eq("user_id", student.id);
  return data!.reduce((sum, e) => sum + e.amount, 0);
};

test("mixed review appears once two topics have been practiced", async ({ page, student }) => {
  await page.goto(COURSE);
  await expect(page.getByRole("heading", { name: "Course challenge" })).toBeVisible();
  await expect(page.getByText("Mixed review")).toHaveCount(0);
  await practiced(student, ["familiar"]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Course challenge" })).toBeVisible();
  await expect(page.getByText("Mixed review")).toHaveCount(0);

  // Someone with the address sees why, and how to get one.
  await page.goto(`${COURSE}/mixed`);
  await expect(page.getByText("Take a quiz on two topics in this course")).toBeVisible();
  await expectAccessible(page);

  await admin.from("topic_mastery").delete().eq("user_id", student.id);
  await practiced(student, ["familiar", "mastered"]);
  await page.getByRole("link", { name: "Back to course" }).click();
  await expect(page).toHaveURL(/sample-course$/);
  await page.reload();
  await expect(page.getByText("10 questions from topics you've practiced. About 13 minutes.")).toBeVisible();
  await expectAccessible(page);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
});

test("a whole set: mixed, private until answered, paid once, and no level changes", async ({
  page,
  student,
}) => {
  const levels: Level[] = ["familiar", "mastered", "attempted", "proficient", "attempted"];
  await practiced(student, levels);
  await page.goto(COURSE);
  await page.getByRole("link", { name: "Review topics" }).click();
  await expect(page.getByRole("heading", { name: /mixed review$/ })).toBeVisible();
  await expectAccessible(page);

  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.status() < 300) bodies.push(r.text().catch(() => ""));
  });
  const row = await begin(page);
  await page.reload();
  await expect(page.locator("#prompt")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const sent = (await Promise.all(bodies)).join("\n");
  const asked = row.item_ids.map((id) => questions.get(id)!);
  expect(sent).toContain(plain(asked[0]!.prompt).slice(0, 20));
  for (const q of asked)
    for (const secret of [...(q.choices ?? []).map((c) => c.explanation), q.explanation])
      if (secret) expect(sent, `${q.id} leaked`).not.toContain(plain(secret));

  // Only practiced topics, every one of them, from both units, and never twice in a row.
  expect(asked).toHaveLength(10);
  expect(new Set(asked.map((q) => q.topicId))).toEqual(new Set(topics.slice(0, 5).map((t) => t.id)));
  for (let i = 1; i < asked.length; i++) expect(asked[i]!.topicId).not.toBe(asked[i - 1]!.topicId);

  await expectAccessible(page);
  const missed = await answer(page, row, 0, false);
  for (let i = 1; i < 10; i++) {
    await page.getByRole("button", { name: "Next" }).click();
    await answer(page, row, i, true);
  }
  await page.getByRole("button", { name: "See results" }).click();
  await expect(page.getByRole("heading", { name: "9 of 10" })).toBeVisible();
  await expect(page.getByText("+90")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Topics" })).toHaveCount(0);
  await expectAccessible(page);
  expect(await xpOf(student)).toBe(90);

  const { data: after } = await admin
    .from("topic_mastery")
    .select("topic_id, level")
    .eq("user_id", student.id);
  expect(Object.fromEntries(after!.map((m) => [m.topic_id, m.level]))).toEqual(
    Object.fromEntries(levels.map((level, i) => [topics[i]!.id, level])),
  );
  const { data: mistakes } = await admin.from("mistakes").select("question_id").eq("user_id", student.id);
  expect(mistakes).toEqual([{ question_id: missed.id }]);

  await page.getByRole("link", { name: "Practice again" }).click();
  await expect(page).toHaveURL(/\/mixed$/);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Course challenge" })).toBeVisible();
});

test("doing the same set again earns nothing", async ({ page, student }) => {
  // These two topics have ten questions between them, so both sets hold the same ones.
  await practiced(student, ["attempted", "attempted"]);
  for (let set = 0; set < 2; set++) {
    await page.goto(`${COURSE}/mixed`);
    const row = await begin(page);
    for (let i = 0; i < 10; i++) {
      await answer(page, row, i, true);
      await page.getByRole("button", { name: i < 9 ? "Next" : "See results" }).click();
    }
    await expect(page.getByRole("heading", { name: "10 of 10" })).toBeVisible();
    await expect(page.getByText("+100")).toHaveCount(set ? 0 : 1);
    expect(await xpOf(student)).toBe(100);
  }
});

test("a set that closes partway doesn't talk about levels", async ({ page, student }) => {
  await practiced(student, ["familiar", "familiar", "familiar"]);
  await page.goto(`${COURSE}/mixed`);
  const row = await begin(page);
  await answer(page, row, 0, true);
  await admin
    .from("activity_sessions")
    .update({ expires_at: new Date(0).toISOString() })
    .eq("user_id", student.id);
  await page.reload();
  await expect(
    page.getByText("This quiz closed after a day. You answered 1 of 10.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Start a new quiz" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});
