// Measures how long the screen takes to react to taps on a phone-sized page with a slowed-down processor.
// Local only. `pnpm measure:taps [rounds]`, after `pnpm build`. To cover a new page, add its taps below.
import { chromium, devices, type Page } from "@playwright/test";
import { signInAs } from "../tests/support/e2e";
import { makeUser, removeUser } from "../tests/support/local";
import { startedQuiz } from "../tests/support/pages";
import { busy, ORIGIN, startSite } from "../tests/support/site";

/** Section 16.1 of the build spec: INP, the wait between a tap and the next frame, stays under 150 ms. */
const LIMIT = 150;
/** The slowdown Lighthouse uses to stand in for a mid-range phone. */
const SLOWER = 4;
const rounds = Number(process.argv[2] ?? 3);

const before = busy();
const stop = await startSite();
const browser = await chromium.launch();
const student = await makeUser("taps");
const worst = new Map<string, number>();
try {
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: ORIGIN });
  const page = await context.newPage();
  await signInAs(page, student);
  await page.addInitScript(() => {
    const waits: number[] = [];
    Object.assign(window, { waits });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { interactionId: number })[])
        if (e.interactionId) waits.push(e.duration);
    }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  });
  const slow = await context.newCDPSession(page);

  const open = async (path: string) => {
    await slow.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await slow.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });
  };
  const tap = async (name: string, find: (p: Page) => ReturnType<Page["locator"]>) => {
    await page.evaluate(() => ((window as unknown as { waits: number[] }).waits.length = 0));
    await find(page).tap();
    await page.waitForTimeout(600);
    const waits = await page.evaluate(() => (window as unknown as { waits: number[] }).waits);
    // Anything under 16 ms isn't reported, so it counts as 16.
    worst.set(name, Math.max(worst.get(name) ?? 0, 16, ...waits));
  };

  for (let i = 0; i < rounds; i++) {
    await open("/c/sample-course/u1/learn/1-1-salt-towns");
    await tap("Learn: open a key term", (p) => p.locator(".reading button[aria-expanded]").first());
    await open("/c/sample-course/u1/learn/1-1-salt-towns");
    await tap("Learn: mark as reviewed", (p) => p.getByRole("button", { name: /eviewed$/ }));
    await tap("Learn: report a mistake", (p) => p.getByRole("button", { name: "Report a mistake" }));
    await open("/c/sample-course/u1/learn/1-1-salt-towns");
    await tap("Learn: open the topic list", (p) => p.getByRole("button", { name: "Topics" }));
    await open(await startedQuiz(student));
    await tap("Quiz: choose an answer", (p) => p.getByRole("radiogroup").locator("label").nth(1));
    await tap("Quiz: submit", (p) => p.getByRole("button", { name: "Submit" }));
    await page
      .getByText(/^(Correct|Not quite)/)
      .first()
      .waitFor();
    await tap("Quiz: next question", (p) => p.getByRole("button", { name: "Next" }));
    await open("/c/sample-course/u1/practice/flashcards");
    await tap("Flashcards: start", (p) => p.getByRole("button", { name: "Start" }));
    await tap("Flashcards: flip", (p) => p.getByRole("button", { name: "Show the other side" }));
    await tap("Flashcards: rate", (p) => p.getByRole("button", { name: /^Easy/ }));
    await open("/settings");
    await tap("Settings: change the theme", (p) => p.getByText(i % 2 ? "Light" : "Dark", { exact: true }));
    await tap("Every page: account menu", (p) => p.locator("header summary"));
  }
} finally {
  await browser.close();
  stop();
  await removeUser(student);
}
console.log(`Load before: ${before}\nLoad after:  ${busy()}`);
console.log(`Slowest of ${rounds} rounds, with the processor slowed ${SLOWER} times:`);
for (const [name, ms] of worst) console.log(`${name.padEnd(32)}${String(ms).padStart(6)} ms`);
const slowest = Math.max(...worst.values());
console.log(`Slowest tap: ${slowest} ms`);
if (slowest >= LIMIT) {
  console.error(`Over the limit: every tap must be under ${LIMIT} ms.`);
  process.exitCode = 1;
}
