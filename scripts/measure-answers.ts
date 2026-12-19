// Times a student answering questions in a real browser and lists the database calls behind each answer.
// Local only. `pnpm measure:answers [answers] [extra ms per database call]`, after `pnpm build`.
import { chromium } from "@playwright/test";
import { admin, makeUser, removeUser } from "../tests/support/local";
import { signInAs } from "../tests/support/e2e";
import sample from "../tests/support/sample";
import { busy, ORIGIN, percentile, startSite, steps, watchDatabase } from "../tests/support/site";

/** Section 16.1 of the build spec: an answer comes back in under 200 ms at the 75th percentile. */
const LIMIT = 200;
const [wanted = 40, delay = 0] = process.argv.slice(2).map(Number);

const unit = sample.units[0]!;
const questions = unit.questions.filter((q) => q.kind === "mcq").map((q) => q.id);
// Submits are limited to 60 a minute, so a fast run would hit the limit and measure the refusal instead.
const perStudent = Math.min(questions.length, 50);

const before = busy();
const database = await watchDatabase(process.env.SUPABASE_URL!, delay);
const stop = await startSite({ SUPABASE_URL: database.url });
const browser = await chromium.launch();
const times: { answer: number; calls: number; inARow: number; after: number }[] = [];
let shown: string[] = [];
try {
  while (times.length < wanted) {
    const student = await makeUser("speed");
    try {
      const { data, error } = await admin
        .from("activity_sessions")
        .insert({
          user_id: student.id,
          kind: "unit_test",
          ref: unit.id,
          course_id: sample.id,
          unit_id: unit.id,
          item_ids: questions,
          choice_orders: {},
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        })
        .select("id")
        .single();
      if (error) throw error;
      const context = await browser.newContext({ baseURL: ORIGIN });
      const page = await context.newPage();
      await signInAs(page, student);
      await page.goto(`/c/${sample.id}/${unit.slug}/practice?session=${data.id}`);
      await page.waitForLoadState("networkidle");
      for (let i = 0; i < perStudent && times.length < wanted; i++) {
        await page.keyboard.press("1");
        // Timed inside the page, from the key press to the moment the result is in it.
        const timing = page.evaluate(
          () =>
            new Promise<{ start: number; end: number }>((done) => {
              let start = 0;
              addEventListener("keydown", () => (start = performance.now()), { once: true, capture: true });
              const watch = new MutationObserver(() => {
                if (!/^(Correct|Not quite)/.test(document.querySelector("#prompt + div")?.textContent ?? ""))
                  return;
                watch.disconnect();
                done({
                  start: performance.timeOrigin + start,
                  end: performance.timeOrigin + performance.now(),
                });
              });
              watch.observe(document.body, { subtree: true, childList: true, characterData: true });
            }),
        );
        await page.evaluate(() => undefined);
        const from = database.calls.length;
        const response = page.waitForResponse((r) => !!r.request().headers()["next-action"]);
        await page.keyboard.press("Enter");
        const [{ start, end }, reply] = await Promise.all([timing, response]);
        // The same response then carries the refreshed page.
        await reply.finished();
        const mine = database.calls.slice(from);
        const needed = mine.filter((c) => c.end && c.end <= end);
        // The first answer also opens database connections, so it's left out.
        if (i > 0) {
          times.push({
            answer: end - start,
            calls: needed.length,
            inARow: steps(needed),
            after: mine.length - needed.length,
          });
          shown = mine.map(
            (c) =>
              `  ${String(Math.round(c.start - start)).padStart(5)} to ${String(Math.round(c.end - start)).padStart(4)} ms  ${c.name}${c.end > end ? "  (after the answer)" : ""}`,
          );
        }
        if (i < perStudent - 1) await page.keyboard.press("Enter");
      }
      await context.close();
    } finally {
      await removeUser(student);
    }
  }
} finally {
  await browser.close();
  stop();
  database.stop();
}

const answer = times.map((t) => t.answer);
const p75 = percentile(answer, 75);
const usual = (key: "calls" | "inARow" | "after") =>
  percentile(
    times.map((t) => t[key]),
    50,
  );
console.log(`Load before: ${before}\nLoad after:  ${busy()}`);
console.log(
  `${times.length} answers${delay ? `, with ${delay} ms added to each database call` : ""}. From key press to result on screen:`,
);
console.log(
  `  half under ${Math.round(percentile(answer, 50))} ms, p75 ${Math.round(p75)} ms, p95 ${Math.round(percentile(answer, 95))} ms, slowest ${Math.round(Math.max(...answer))} ms`,
);
console.log(
  `Database calls before the result: ${usual("calls")}, in ${usual("inARow")} steps. After it: ${usual("after")}.`,
);
console.log(`The last answer, call by call:\n${shown.join("\n")}`);
if (p75 >= LIMIT) {
  console.error(`Over the limit: p75 must be under ${LIMIT} ms.`);
  process.exitCode = 1;
}
