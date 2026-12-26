// Times how long each page takes the server to answer, and lists the database calls behind it.
// Local only. `pnpm measure:pages [runs per page] [extra ms per database call] [page name]`, after `pnpm build`.
// The extra ms stands in for the distance between the site and the database, so calls that wait on each other show.
// SHOW_CALLS=1 also lists each page's calls.
import { cookiesFor } from "../tests/support/browserless";
import { makeUser, removeUser } from "../tests/support/local";
import { PAGES, pathOf } from "../tests/support/pages";
import { busy, ORIGIN, percentile, startSite, steps, watchDatabase } from "../tests/support/site";

const [runs = 5, delay = 30] = process.argv.slice(2, 4).map(Number);
const only = process.argv[4];
const pages = PAGES.filter((p) => !p.signedOut && (!only || p.name === only));
if (!pages.length) throw new Error(`No page called "${only}" in tests/support/pages.ts.`);

const before = busy();
const database = await watchDatabase(process.env.SUPABASE_URL!, delay);
const stop = await startSite({ SUPABASE_URL: database.url });
const student = await makeUser("pages");
try {
  const cookie = await cookiesFor(student);
  console.log(
    `Median of ${runs} per page, ${delay} ms added to each database call. Load at the start: ${before}`,
  );
  console.log(`${"Page".padEnd(28)}${["Answer", "Calls", "In a row"].map((h) => h.padStart(10)).join("")}`);
  for (const visit of pages) {
    const url = ORIGIN + (await pathOf(visit, student));
    const rows: { ms: number; calls: number; inARow: number }[] = [];
    // The first visit warms up the page's code, so it's left out.
    for (let i = 0; i <= runs; i++) {
      const from = database.calls.length;
      const start = performance.now();
      const reply = await fetch(url, { headers: { cookie }, redirect: "manual" });
      await reply.text();
      const ms = performance.now() - start;
      if (reply.status !== 200) throw new Error(`${visit.name} answered ${reply.status}.`);
      const mine = database.calls.slice(from);
      if (i > 0) rows.push({ ms, calls: mine.length, inARow: steps(mine) });
      if (i === 1 && process.env.SHOW_CALLS)
        console.log(mine.map((c) => `${c.name} ${c.start % 100000}-${c.end % 100000}`));
    }
    const middle = (pick: (r: (typeof rows)[number]) => number) => percentile(rows.map(pick), 50);
    console.log(
      visit.name.padEnd(28) +
        [`${Math.round(middle((r) => r.ms))} ms`, middle((r) => r.calls), middle((r) => r.inARow)]
          .map((c) => String(c).padStart(10))
          .join(""),
    );
  }
} finally {
  await removeUser(student);
  stop();
  database.stop();
}
