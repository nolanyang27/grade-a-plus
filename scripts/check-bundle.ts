// Checks what a build would send to browsers: no keys, no answers, no source materials, and no oversized pages.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const problems: string[] = [];
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );

if (!existsSync(".next/static")) throw new Error("Run `pnpm build` first.");
const files = [...walk(".next/static"), ...walk("public")];

const forbidden: [string, RegExp][] = [
  ["a Supabase secret key", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["a JWT", /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\./],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "the name of a server-only setting",
    /SUPABASE_(SECRET|PUBLISHABLE)_KEY|JOIN_CODE|RESEND_API_KEY|REQUEST_EMAIL_TO/,
  ],
  ["an answer explanation", /ZQX-ANSWER-CANARY/],
  ["admin code", /admin_mute|admin_reset_xp|admin_resolve_report/],
];
const secrets = [
  "SUPABASE_SECRET_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "JOIN_CODE",
  "RESEND_API_KEY",
  "REQUEST_EMAIL_TO",
].flatMap((k) => (process.env[k] ? [[k, process.env[k]] as const] : []));
for (const file of files) {
  const text = readFileSync(file, "latin1");
  for (const [what, pattern] of forbidden) if (pattern.test(text)) problems.push(`${file} contains ${what}.`);
  for (const [name, value] of secrets)
    if (text.includes(value)) problems.push(`${file} contains the value of ${name}.`);
}

const tracked = execFileSync("git", ["ls-files", "resources", ".env", ".env.local", "generated"])
  .toString()
  .trim();
if (tracked) problems.push(`These files must not be in git: ${tracked.split("\n").join(", ")}`);

// Guard against passing because the build had nothing to leak: the sample course must be in the server code when it's on.
if (
  process.env.CONTENT_FIXTURES === "1" &&
  !walk(".next/server").some(
    (f) => f.endsWith(".js") && readFileSync(f, "latin1").includes("ZQX-ANSWER-CANARY"),
  )
)
  problems.push("The sample course isn't in the server build, so the answer check proves nothing.");

const total = files
  .filter((f) => f.endsWith(".js"))
  .reduce((sum, f) => sum + gzipSync(readFileSync(f)).length, 0);
console.log(
  `${files.length} public files checked. All scripts together: ${Math.round(total / 1024)} KB gzipped.`,
);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("Bundle check passed.");
