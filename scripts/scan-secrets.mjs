// Fails if anything that looks like a secret, or anything from resources/, is tracked or staged.
// Usage: node scripts/scan-secrets.mjs            (all tracked files)
//        node scripts/scan-secrets.mjs --staged   (what is about to be committed)
import { execFileSync } from "node:child_process";

const staged = process.argv.includes("--staged");
const git = (...args) => execFileSync("git", args, { maxBuffer: 256 * 1024 * 1024 });

const files = git(
  ...(staged ? ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"] : ["ls-files", "-z"]),
)
  .toString()
  .split("\0")
  .filter(Boolean);

const PATTERNS = [
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{10,}/],
  ["Supabase access token", /\bsbp_[a-f0-9]{20,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/],
  ["Google OAuth client secret", /\bGOCSPX-[A-Za-z0-9_-]{10,}/],
  ["Google API key", /\bAIza[A-Za-z0-9_-]{30,}/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ["Vercel token", /\bvc[a-z]_[A-Za-z0-9]{20,}/],
  ["Resend key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{10,}/],
  ["AWS access key", /\bAKIA[A-Z0-9]{16}\b/],
  ["Private key", /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
  ["Database URL with password", /postgres(?:ql)?:\/\/[^\s:/@]+:(?!postgres@|\$|\[|<)[^\s@]+@/],
];
const FORBIDDEN_PATHS = [
  ["resources/ is never committed", /^resources\//],
  [".env files are never committed", /(^|\/)\.env(?!\.example$)(\.|$)/],
  ["key files are never committed", /\.(pem|p12|key)$/],
];

const problems = [];
for (const file of files) {
  for (const [why, re] of FORBIDDEN_PATHS) if (re.test(file)) problems.push(`${file}: ${why}`);
  let text;
  try {
    text = staged
      ? git("show", `:${file}`).toString("latin1")
      : git("show", `HEAD:${file}`).toString("latin1");
  } catch {
    continue; // not in HEAD yet, or a submodule
  }
  text.split("\n").forEach((line, i) => {
    // Never print the match itself: CI logs on a public repo are public.
    for (const [name, re] of PATTERNS) if (re.test(line)) problems.push(`${file}:${i + 1}: ${name}`);
  });
}

if (problems.length) {
  console.error("Blocked. Possible secrets or private files:\n" + problems.map((p) => "  " + p).join("\n"));
  process.exit(1);
}
console.log(`Secret scan passed (${files.length} files).`);
