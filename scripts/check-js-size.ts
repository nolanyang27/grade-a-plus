// Lists how much gzipped JavaScript each page needs and fails when one is over its limit. Run after `pnpm build`.
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

/** KB, from section 16.1 of the build spec. A page without a limit there is listed but never fails. */
const LIMITS: Record<string, number> = {
  "/": 150,
  "/c/[course]/[unit]/learn/[topic]": 120,
};

const STATS = ".next/diagnostics/route-bundle-stats.json";
if (!existsSync(STATS)) throw new Error("Run `pnpm build` first.");
const routes = JSON.parse(readFileSync(STATS, "utf8")) as { route: string; firstLoadChunkPaths: string[] }[];
const { rootMainFiles } = JSON.parse(readFileSync(".next/build-manifest.json", "utf8")) as {
  rootMainFiles: string[];
};

const sizes = new Map<string, number>();
const sizeOf = (file: string) => {
  if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(file)).length / 1024);
  return sizes.get(file)!;
};
const total = (files: string[]) => files.reduce((sum, file) => sum + sizeOf(file), 0);
const framework = total(rootMainFiles.map((file) => `.next/${file}`));

const rows = routes
  .map(({ route, firstLoadChunkPaths }) => ({ route, size: total(firstLoadChunkPaths) }))
  .sort((a, b) => b.size - a.size || a.route.localeCompare(b.route));
const missing = Object.keys(LIMITS).filter((route) => !rows.some((r) => r.route === route));
if (missing.length) throw new Error(`No such page: ${missing.join(", ")}. Was it renamed?`);

console.log(`React and Next.js are ${framework.toFixed(1)} KB of every page. The rest is ours.\n`);
console.log(`${"Page".padEnd(42)}${"Total".padStart(8)}${"Ours".padStart(8)}${"Limit".padStart(8)}`);
for (const { route, size } of rows) {
  const limit = LIMITS[route];
  const cells = [size.toFixed(1), (size - framework).toFixed(1), limit ? `< ${limit}` : ""];
  console.log(
    route.padEnd(42) +
      cells.map((c) => c.padStart(8)).join("") +
      (limit && size >= limit ? `  over by ${(size - limit).toFixed(1)}` : ""),
  );
}
if (rows.some(({ route, size }) => LIMITS[route] && size >= LIMITS[route])) {
  console.error("\nSome pages are over their limit.");
  process.exit(1);
}
