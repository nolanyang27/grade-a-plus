// What scripts/test-spam.ts stands on: the server it floods, its made-up students, the clock, the report, and cleaning up.
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { act, cookiesFor, send, SITE, type Reply } from "./browserless";
import { admin, makeUser, type TestUser } from "./local";

export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
export const times = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));
export const count = <T>(list: T[], is: (x: T) => boolean) => list.filter(is).length;

/** Throws on a database error, so a failed read can't pass for an empty one. */
export async function rows<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new Error(`database: ${JSON.stringify(error)}`);
  return data!;
}
/** The query goes in as input, because a list of everything a run made is too long for a command line. */
const sql = (query: string) =>
  execFileSync(
    "docker",
    ["exec", "-i", "supabase_db_grade-aplus", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"],
    {
      input: query,
    },
  )
    .toString()
    .trim();

// The report

type Row = { section: string; limit: string; sent: string; through: string; held: boolean };
const report: Row[] = [];
export function result(section: string, limit: string, sent: string, through: string, held: boolean) {
  report.push({ section, limit, sent, through, held });
  console.log(`${held ? "held  " : "FAILED"}  ${section}: ${limit}. Sent ${sent}. Got through: ${through}.`);
}
export const failures = () => count(report, (r) => !r.held);
export function printReport() {
  console.log("\n| | Limit | Sent | Got through | Held |\n| --- | --- | --- | --- | --- |");
  for (const r of report)
    console.log(`| ${r.section} | ${r.limit} | ${r.sent} | ${r.through} | ${r.held ? "yes" : "NO"} |`);
}

// The clock. Limits go by the database's clock, so the test does too.

let ahead = 0;
/** Asks the database for the time a few times and believes the quickest answer. Right to about a tenth of a second. */
export function setClock() {
  let quickest = Infinity;
  for (let i = 0; i < 6; i++) {
    const asked = Date.now();
    const database = Number(sql("select extract(epoch from clock_timestamp())")) * 1000;
    const took = Date.now() - asked;
    if (took >= quickest) continue;
    quickest = took;
    ahead = database - (asked + took / 2);
  }
}
const seconds = () => (Date.now() + ahead) / 1000;
const left = (window: number) => window - (seconds() % window);
/** How far off the clock might be, so nothing is sent or counted right at a boundary. */
const EDGE = 0.5;
export const nextWindow = (window: number) => sleep((left(window) + EDGE) * 1000);

/**
 * Runs a burst inside one fixed window. Waits for a new window when this one is nearly over. If the burst still
 * crossed into the next one, the count means nothing, so it runs again. `burst` has to make its own new student.
 */
export async function inOneWindow<T>(window: number, room: number, burst: () => Promise<T>): Promise<T> {
  for (let tries = 0; tries < 5; tries++) {
    if (left(window) < room) await nextWindow(window);
    const started = Math.floor(seconds() / window);
    const value = await burst();
    if (Math.floor((seconds() + EDGE) / window) === started) return value;
    console.log("        A window ended partway through. Trying again with a new student.");
  }
  throw new Error(`Five bursts in a row didn't fit in ${window} seconds. Is this computer very busy?`);
}

/** Daily limits start over at midnight UTC or midnight Pacific. A run takes a few minutes, so it waits out a close one. */
export async function avoidMidnight(minutes: number) {
  const pacific = new Date(Date.now() + ahead).toLocaleTimeString("en-GB", {
    timeZone: "America/Los_Angeles",
  });
  const [h, m, s] = pacific.split(":").map(Number) as [number, number, number];
  const soonest = Math.min(left(86400), 86400 - (h * 3600 + m * 60 + s));
  if (soonest > minutes * 60) return;
  console.log(`A day ends in ${Math.ceil(soonest / 60)} minutes, so this starts right after.`);
  await sleep(soonest * 1000 + 2000);
}

// The site

let server: ReturnType<typeof spawn> | undefined;
let log = "";
export const serverRunning = () => server?.exitCode === null;
/** How many errors the server has logged so far. */
export const serverErrors = () => log.split("\n").filter((line) => line.startsWith("⨯")).length;
export const serverLog = () => log;

/** Starts this checkout's own build. Never uses a server that's already running, which could be another build. */
export async function startSite() {
  if (!existsSync(".next/BUILD_ID")) throw new Error("There's no build to test. Run pnpm build first.");
  const taken = await fetch(SITE).then(
    () => true,
    () => false,
  );
  if (taken) throw new Error(`Something is already running at ${SITE}. Stop it first.`);
  server = spawn("node_modules/.bin/next", ["start", "-H", "localhost", "-p", new URL(SITE).port], {
    // Color codes would hide the mark that error lines start with.
    env: { ...process.env, NODE_ENV: "production", NO_COLOR: "1", FORCE_COLOR: undefined },
  });
  for (const stream of [server.stdout!, server.stderr!]) stream.on("data", (chunk) => (log += chunk));
  for (let i = 0; i < 100; i++) {
    if (!serverRunning()) break;
    if (
      await send("/sign-in").then(
        (r) => r.status === 200,
        () => false,
      )
    )
      return;
    await sleep(200);
  }
  throw new Error(`The site didn't start:\n${log}`);
}
export async function stopSite() {
  if (!server || !serverRunning()) return;
  const ended = new Promise((done) => server!.once("exit", done));
  server.kill();
  await Promise.race([ended, sleep(5000)]);
  server.kill("SIGKILL");
}
// However the run ends, the site doesn't keep running.
process.once("exit", () => server?.kill("SIGKILL"));

// Students

const made = { ids: new Set<string>(), emails: new Set<string>(), ips: new Set<string>() };
export const PREFIX = "spam";

export type Student = TestUser & {
  cookie: string;
  nickname: string;
  act: (path: string, name: string, ...args: unknown[]) => Promise<Reply>;
};
/** A new, signed-in student who has never done anything. */
export async function student(profile: Record<string, unknown> = {}): Promise<Student> {
  const nickname = `Spam ${randomBytes(6).toString("hex")}`;
  const user = await makeUser(PREFIX, { nickname, ...profile });
  made.ids.add(user.id);
  made.emails.add(user.email);
  const cookie = await cookiesFor(user);
  return { ...user, nickname, cookie, act: (path, name, ...args) => act(path, name, args, { cookie }) };
}
/** An account that only has to exist, such as a group member. */
export async function bystander(): Promise<string> {
  const email = newEmail();
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  made.ids.add(data.user.id);
  return data.user.id;
}
export function newEmail(ending = ""): string {
  const email = `test-${PREFIX}-${randomBytes(6).toString("hex")}${ending}@bcp.org`;
  made.emails.add(email);
  return email;
}
/** Vercel sets x-real-ip itself. Here the test sets it, which is the only way to be more than one visitor. */
export function newIp(): string {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
  made.ips.add(ip);
  return ip;
}

/** The limiter's key for one student, email, or address. The same as in lib/rate-limit.ts. */
export const limitKey = (limit: string, who: string) =>
  `${limit}:${createHash("sha256").update(who.toLowerCase()).digest("hex").slice(0, 32)}`;

// Cleaning up

const list = (values: Iterable<string>) => [...values].map((v) => `'${v}'`).join(",") || "null";

/**
 * Deletes everything the run made and returns any tables that still hold some of it. After a run that stopped early,
 * the last requests may still be saving, so it looks again.
 */
export async function cleanUp(limits: string[]): Promise<string[]> {
  for (let tries = 1; ; tries++) {
    const left = await sweep(limits);
    if (!left.length || tries === 5) return left;
    await sleep(2000);
  }
}

async function sweep(limits: string[]): Promise<string[]> {
  // The sign-in form makes accounts of its own, and a run that was killed may have left some behind.
  const found = sql(
    `select id || ' ' || email from auth.users where email in (${list(made.emails)})
      or (email like 'test-${PREFIX}-%@bcp.org' and created_at < now() - interval '1 hour')`,
  );
  for (const line of found.split("\n").filter(Boolean)) {
    const [id, email] = line.split(" ") as [string, string];
    made.ids.add(id);
    made.emails.add(email);
  }
  const ids = list(made.ids);
  const keys = list(
    limits.flatMap((l) => [...made.ids, ...made.emails, ...made.ips].map((who) => limitKey(l, who))),
  );
  const emails = list(made.emails);
  const logged = `payload->>'actor_username' in (${emails}) or payload->'traits'->>'user_email' in (${emails})`;
  const comments = `select 'comment:' || id from public.comments where user_id in (${ids})`;
  sql(`begin;
    delete from public.moderation_log where target in (${comments}) or admin_id in (${ids});
    delete from public.comments where user_id in (${ids});
    delete from public.reports where user_id in (${ids});
    delete from public.feedback where user_id in (${ids});
    delete from auth.flow_state where user_id in (${ids});
    delete from auth.users where id in (${ids});
    delete from auth.audit_log_entries where ${logged};
    delete from public.rate_limits where key in (${keys});
    commit;`);
  const mail = new URL(process.env.SUPABASE_URL!);
  mail.port = "55324";
  for (const email of made.emails)
    await fetch(new URL(`/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, mail), {
      method: "DELETE",
    });

  const columns = sql(
    `select c.table_schema || '.' || c.table_name || '.' || c.column_name from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name) where t.table_type = 'BASE TABLE'
      and c.table_schema in ('public', 'auth')
      and c.column_name in ('user_id', 'owner_id', 'admin_id', 'created_by', 'resolved_by')
      union select 'auth.users.id' union select 'public.profiles.id'`,
  ).split("\n");
  const search = (table: string, where: string) =>
    `select '${table}: ' || count(*) from ${table} where ${where} having count(*) > 0`;
  const left = sql(
    [
      ...columns.map((c) => {
        const [schema, table, column] = c.split(".");
        return search(`${schema}.${table}`, `${column}::text in (${ids})`);
      }),
      search("public.rate_limits", `key in (${keys})`),
      search("auth.audit_log_entries", logged),
    ].join(" union all "),
  );
  return left.split("\n").filter(Boolean);
}
