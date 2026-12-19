// Runs Lighthouse on the production build, signed in as a test student, and compares it with the build spec.
// Local only. `pnpm check:lighthouse [runs per page] [page name]`, after `pnpm build`.
import { chromium } from "@playwright/test";
import lighthouse, { type Result } from "lighthouse";
import { signInAs } from "../tests/support/e2e";
import { makeUser, removeUser } from "../tests/support/local";
import { PAGES, pathOf } from "../tests/support/pages";
import { busy, ORIGIN, percentile, startSite } from "../tests/support/site";

// Section 16.1 of the build spec. Lighthouse's default phone stands in for "a mid-range phone, 4G".
const SCORE = 95;
const LCP = 1800;
const CLS = 0.05;
/** Every other page asks search engines not to list it, which Lighthouse counts against SEO. */
const LISTED = ["landing", "privacy", "terms", "about", "community guidelines"];
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"] as const;

const runs = Number(process.argv[2] ?? 3);
const only = process.argv[3];
const debugPort = 9300 + (Number(new URL(ORIGIN).port) % 100);

const pages = [{ name: "landing", path: "/", title: "", signedOut: true as const }, ...PAGES].filter(
  (p) => !only || p.name === only,
);
if (!pages.length) throw new Error(`No page called "${only}" in tests/support/pages.ts.`);

const before = busy();
const stop = await startSite();
const browser = await chromium.launch({ args: [`--remote-debugging-port=${debugPort}`] });
const student = await makeUser("lighthouse");
let failed = false;
try {
  const context = await browser.newContext();
  await signInAs(await context.newPage(), student);
  const cookie = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  await context.close();
  console.log(`Median of ${runs} per page. Load at the start: ${before}`);
  console.log(
    `${"Page".padEnd(28)}${["Perf", "A11y", "Best", "SEO", "LCP", "CLS", "TBT"].map((h) => h.padStart(8)).join("")}`,
  );
  for (const visit of pages) {
    const url = ORIGIN + (await pathOf(visit, student));
    const results: Result[] = [];
    for (let i = 0; i < runs; i++) {
      const result = await lighthouse(url, {
        port: debugPort,
        logLevel: "silent",
        onlyCategories: [...CATEGORIES],
        extraHeaders: visit.signedOut ? {} : { Cookie: cookie },
      });
      const lhr = result?.lhr;
      if (!lhr || lhr.runtimeError) throw new Error(`${visit.name}: ${lhr?.runtimeError?.message}`);
      // A signed-out redirect would score the wrong page.
      if (lhr.finalDisplayedUrl !== url)
        throw new Error(`${visit.name} went to ${lhr.finalDisplayedUrl} instead.`);
      results.push(lhr);
    }
    const middle = (pick: (lhr: Result) => number) => percentile(results.map(pick), 50);
    const scores = CATEGORIES.map((c) => Math.round(middle((r) => r.categories[c]!.score! * 100)));
    const metric = (id: string) => middle((r) => r.audits[id]!.numericValue!);
    const [lcp, cls, tbt] = [
      metric("largest-contentful-paint"),
      metric("cumulative-layout-shift"),
      metric("total-blocking-time"),
    ];
    const cells = [
      ...scores.map(String),
      `${(lcp / 1000).toFixed(2)}s`,
      cls.toFixed(3),
      `${Math.round(tbt)}ms`,
    ];
    console.log(visit.name.padEnd(28) + cells.map((c) => c.padStart(8)).join(""));
    const misses = [
      ...CATEGORIES.filter((_, i) => scores[i]! < SCORE).flatMap((c) => {
        const last = results.at(-1)!;
        const why = last.categories[c]!.auditRefs.filter(
          ({ id, weight }) => weight > 0 && (last.audits[id]!.score ?? 1) < 0.9,
        ).map((a) => a.id);
        if (!LISTED.includes(visit.name) && why.join() === "is-crawlable") return [];
        return `${c} is under ${SCORE} (${why.join(", ")})`;
      }),
      ...(lcp >= LCP ? [`LCP isn't under ${LCP / 1000}s`] : []),
      ...(cls >= CLS ? [`CLS isn't under ${CLS}`] : []),
    ];
    for (const miss of misses) console.log(`  ${miss}`);
    failed ||= misses.length > 0;
  }
  console.log(`Load at the end: ${busy()}`);
} finally {
  await browser.close();
  stop();
  await removeUser(student);
}
if (failed) process.exitCode = 1;
