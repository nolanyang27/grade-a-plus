// Checks the site the way it launches: built with no courses, from a clean copy, as Vercel does.
// The copy has its own build folder, content, and port, so the normal build and tests aren't touched.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const port = String(Number(execFileSync("sh", ["scripts/port.sh"]).toString()) + 1000);
const env = {
  ...process.env,
  CONTENT_FIXTURES: "",
  CONTENT_DRAFTS: "",
  PORT: port,
  SITE_URL: `http://localhost:${port}`,
};

const site = realpathSync(mkdtempSync(join(tmpdir(), "grade-aplus-empty-")));
let code = 1;
try {
  // Committed files and new ones, but nothing git ignores: no sample course, settings, or old build.
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
    .toString()
    .split("\0");
  for (const file of new Set(files))
    // This check stays right once there are real courses.
    if (file && existsSync(file) && !file.startsWith("content/courses/")) cpSync(file, join(site, file));
  const run = (...args: string[]) => execFileSync("pnpm", args, { cwd: site, env, stdio: "inherit" });
  run("install", "--frozen-lockfile", "--prefer-offline", "--ignore-scripts");
  run("build");
  const test = ["exec", "playwright", "test", "-c", "playwright.empty.config.ts", ...process.argv.slice(2)];
  code = spawnSync("pnpm", test, { env: { ...env, EMPTY_SITE: site }, stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(site, { recursive: true, force: true });
}
process.exit(code);
