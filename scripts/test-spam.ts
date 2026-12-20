// Floods a production build with requests, many at once and one after another, and checks that every limit holds.
// Local only: it starts the build itself, and refuses any site or database that isn't on this computer.
import { readFileSync } from "node:fs";
import { DAY_LIMIT, SLOW_DOWN, TOO_MANY_ACCOUNTS, TOO_MANY_TRIES } from "../lib/messages";
import type { Question } from "../lib/content/types";
import type { Round } from "../lib/play/round";
import {
  act,
  actionIds,
  post,
  replyIn,
  send,
  sendAct,
  SITE,
  type Reply,
  type Sent,
} from "../tests/support/browserless";
import { admin } from "../tests/support/local";
import sample from "../tests/support/sample";
import {
  avoidMidnight,
  bystander,
  cleanUp,
  count,
  failures,
  inOneWindow,
  limitKey,
  newEmail,
  newIp,
  nextWindow,
  printReport,
  result,
  rows,
  serverErrors,
  serverLog,
  serverRunning,
  setClock,
  sleep,
  startSite,
  stopSite,
  student,
  times,
  type Student,
} from "../tests/support/spam";

const COURSE = "sample-course";
const [U1, U2] = [`${COURSE}.u1`, `${COURSE}.u2`];
const PRACTICE = `/c/${COURSE}/u1/practice`;
const PLAY = `/c/${COURSE}/u1/play/order`;
const COMMUNITY = `/c/${COURSE}/u2/community`;
const NOWHERE = "00000000-0000-4000-8000-000000000000";
const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

// 1. Every entry in lib/rate-limit.ts

/** True when a request got past the limiter, whatever happened to it after that. */
type Try = (i: number) => Promise<boolean>;
type Limit = { max: number; window: number; what: string; fresh: () => Promise<Try> };

/** A student's own limit. `message` is what the site says once it's used up. */
const perStudent =
  (message: string, call: (s: Student, i: number) => Promise<Reply>) => async (): Promise<Try> => {
    const s = await student();
    return async (i) => (await call(s, i)).error !== message;
  };
const PASSWORD = "river-otter-piano-41";
const signIn = (email: string, ip: string, password = "not-their-password-9", cookie = "") =>
  act("/sign-in", "signIn", [{ email: "" }, form({ email, password })], { ip, cookie });
/** Sign-up is open on the site these flood, so `code` only counts where the join code is on. */
const signUp = (email: string, ip: string, code = "") =>
  act(
    "/sign-in",
    "createAccount",
    [{ email: "" }, form({ email, nickname: "Spam test", password: PASSWORD, code })],
    { ip },
  );
const tried = (reply: Reply) => ![TOO_MANY_TRIES, TOO_MANY_ACCOUNTS].includes(reply.error ?? "");
/** The cookie a browser keeps once it has signed in to this account. */
async function knownDevice(s: Student): Promise<string> {
  const changed = await admin.auth.admin.updateUserById(s.id, { password: PASSWORD });
  if (changed.error) throw changed.error;
  const typed = form({ email: s.email, password: PASSWORD });
  const { headers } = await sendAct("/sign-in", "signIn", [{ email: "" }, typed], { ip: newIp() });
  return /known=[^;]+/.exec(headers.get("set-cookie") ?? "")![0];
}

/** A topic that doesn't exist counts as a start, but saves no quiz. */
const startNothing = (s: Student) => s.act(PRACTICE, "startQuiz", { kind: "topic_quiz", topic: "nothing" });

const LIMITS: Record<string, Limit> = {
  signInEmail: {
    max: 10,
    window: 10 * MINUTE,
    what: "Passwords tried for one email from new devices, 10 per 10 minutes",
    fresh: async () => {
      const email = newEmail();
      return async () => tried(await signIn(email, newIp()));
    },
  },
  signInKnown: {
    max: 10,
    window: 10 * MINUTE,
    what: "Passwords tried on a student's own devices, 10 per 10 minutes",
    fresh: async () => {
      const s = await student();
      const cookie = await knownDevice(s);
      await rows(
        admin.from("rate_limits").delete().eq("key", limitKey("signInKnown", s.email)).select("key"),
      );
      return async () => tried(await signIn(s.email, newIp(), undefined, cookie));
    },
  },
  signInIp: {
    max: 300,
    window: 10 * MINUTE,
    what: "Passwords tried from one network, 300 per 10 minutes",
    fresh: async () => {
      const ip = newIp();
      return async () => tried(await signIn(newEmail(), ip));
    },
  },
  joinIp: {
    max: 100,
    window: 10 * MINUTE,
    what: "Join codes tried from one network, 100 per 10 minutes",
    fresh: async () => {
      const ip = newIp();
      return async () => tried(await signUp(newEmail(), ip, randomCode()));
    },
  },
  createIp: {
    max: 300,
    window: HOUR,
    what: "Accounts made from one network, 300 an hour",
    fresh: async () => {
      const ip = newIp();
      return async () => tried(await signUp(newEmail(), ip));
    },
  },
  changePassword: {
    max: 5,
    window: 10 * MINUTE,
    what: "Tries at a student's password in Settings, to change it or delete the account, 5 per 10 minutes",
    fresh: perStudent(TOO_MANY_TRIES, (s, i) =>
      i % 2
        ? s.act("/settings", "deleteAccount", "DELETE", "not-their-password-9")
        : s.act(
            "/settings",
            "changePassword",
            {},
            form({ current: "not-their-password-9", password: PASSWORD }),
          ),
    ),
  },
  quizStart: {
    max: 20,
    window: MINUTE,
    what: "Quiz starts, 20 a minute",
    fresh: perStudent(SLOW_DOWN, startNothing),
  },
  quizDay: {
    max: 200,
    window: DAY,
    what: "Quiz starts, 200 a day",
    fresh: async () => {
      const s = await student();
      // The minute's limit would answer first, so this student gets plenty of room in it for the next ten minutes.
      const now = Math.floor(Date.now() / 60_000) * 60_000;
      const roomy = times(12, (i) => ({
        key: limitKey("quizStart", s.id),
        window_start: new Date(now + (i - 1) * 60_000).toISOString(),
        count: -1000,
      }));
      await rows(admin.from("rate_limits").insert(roomy).select("key"));
      return async () => (await startNothing(s)).error !== DAY_LIMIT;
    },
  },
  answer: {
    max: 60,
    window: MINUTE,
    what: "Answers and game moves together, 60 a minute",
    fresh: perStudent(SLOW_DOWN, (s, i) =>
      i % 3 === 0
        ? s.act(PLAY, "playMove", { session: NOWHERE, a: 0, b: 0 })
        : i % 3 === 1
          ? s.act(PRACTICE, "selfScore", { session: NOWHERE, question: "x", points: [] })
          : s.act(PRACTICE, "answerQuestion", { session: NOWHERE, question: "x", answer: { choice: 0 } }),
    ),
  },
  game: {
    max: 20,
    window: MINUTE,
    what: "Game starts and finishes together, 20 a minute",
    fresh: perStudent(SLOW_DOWN, (s, i) =>
      i % 2
        ? s.act(PLAY, "startGame", { unit: U1, game: "order" })
        : s.act(PLAY, "finishGame", { session: NOWHERE, answer: [] }),
    ),
  },
  star: {
    max: 60,
    window: MINUTE,
    what: "Stars, 60 a minute",
    fresh: perStudent(SLOW_DOWN, (s) =>
      s.act(PRACTICE, "setStar", { kind: "card", id: "nothing", on: true }),
    ),
  },
  vote: {
    max: 60,
    window: MINUTE,
    what: "Helpful votes, 60 a minute",
    fresh: perStudent(SLOW_DOWN, (s) => s.act(COMMUNITY, "voteHelpful", 9e15, true)),
  },
  report: {
    max: 20,
    window: DAY,
    what: "Reports on comments and content together, 20 a day",
    // Reports on things that don't exist still count, and don't fill the admins' queue.
    fresh: perStudent(DAY_LIMIT, (s, i) =>
      i % 2
        ? s.act(COMMUNITY, "reportComment", { id: 9e15, reason: "spam", note: "" })
        : s.act(`/c/${COURSE}/u1/learn`, "reportMistake", { target: "nothing", kind: "wrong", message: "" }),
    ),
  },
  groupCreate: {
    max: 5,
    window: DAY,
    what: "New groups, 5 a day",
    fresh: perStudent(DAY_LIMIT, (s, i) => s.act("/groups", "createGroup", `Spam group ${i}`)),
  },
  groupJoin: {
    max: 20,
    window: DAY,
    what: "Invite codes, right or wrong, 20 a day",
    fresh: perStudent(DAY_LIMIT, (s) => s.act("/groups", "joinGroup", randomCode())),
  },
  export: {
    max: 5,
    window: HOUR,
    what: "Downloads of a student's own data, 5 an hour",
    fresh: async () => {
      const s = await student();
      return async () => (await send("/api/export", { headers: { cookie: s.cookie } })).status !== 429;
    },
  },
  any: {
    max: 300,
    window: MINUTE,
    what: "Everything a student does together, 300 a minute",
    fresh: async () => {
      const s = await student();
      return async (i) =>
        i % 3
          ? (await send(`/api/search/${COURSE}`, { headers: { cookie: s.cookie } })).status !== 429
          : (await s.act("/settings", "sendFeedback", 0)).error !== SLOW_DOWN;
    },
  },
};
const randomCode = () =>
  times(8, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");

/** Reads the limits from the source, so a new one, or a changed number, fails here until it's tested. */
function checkCoverage() {
  const source = readFileSync("lib/rate-limit.ts", "utf8");
  const size: Record<string, number> = { MINUTE, HOUR, DAY };
  const table = /const LIMITS = \{([^}]+)\}/.exec(source)![1]!;
  const real = [...table.matchAll(/(\w+): \[(\d+), ([^\]]+)\]/g)].map(([, name, max, window]) => {
    const length = window!.split("*").reduce((n, x) => n * (size[x.trim()] ?? Number(x)), 1);
    return `${name} ${max}/${length}`;
  });
  const tested = Object.entries(LIMITS).map(([name, l]) => `${name} ${l.max}/${l.window}`);
  const missing = real.filter((x) => !tested.includes(x));
  const all =
    !missing.length && real.length === table.trim().split("\n").length && real.length === tested.length;
  result(
    "Rate limits",
    "Every entry in lib/rate-limit.ts is tested here",
    `${real.length} entries`,
    missing.join(", ") || "none untested",
    all,
  );
}

/** One flooded email can't lock its network out, and a network that's out of tries can't lock anyone's email. */
async function sharedNetwork() {
  const counted = async (limit: string, who: string) =>
    sum(
      (await rows(admin.from("rate_limits").select("count").eq("key", limitKey(limit, who)))).map(
        (r: { count: number }) => r.count,
      ),
    );
  const used = await inOneWindow(10 * MINUTE, 40, async () => {
    const s = await student();
    const cookie = await knownDevice(s);
    // Getting that cookie used one of this email's ten tries. The guesses below need all ten.
    await rows(admin.from("rate_limits").delete().eq("key", limitKey("signInEmail", s.email)).select("key"));
    const [ip, full, other] = [newIp(), newIp(), newEmail()];
    for (let i = 0; i < 50; i++) await signIn(s.email, ip);
    const stranger = await signIn(s.email, newIp(), PASSWORD);
    const own = await signIn(s.email, ip, PASSWORD, cookie);
    const start = Math.floor(Date.now() / 600_000) * 600_000;
    const row = { key: limitKey("signInIp", full), window_start: new Date(start).toISOString(), count: 300 };
    await rows(admin.from("rate_limits").insert(row).select("key"));
    for (let i = 0; i < 50; i++) await signIn(other, full);
    return {
      stranger: !!stranger.redirect,
      own: !!own.redirect,
      network: await counted("signInIp", ip),
      other: await counted("signInEmail", other),
    };
  });
  const say = (what: string, sent: string, got: string, held: boolean) =>
    result("Sign-in", what, sent, got, held);
  say(
    "The right password from a new device, after 50 wrong ones",
    "1",
    used.stranger ? "1" : "0",
    !used.stranger,
  );
  say("The right password on the student's own device, after that", "1", used.own ? "1" : "0", used.own);
  say("Guesses at one email that use up its network's tries", "50", `${used.network}`, used.network === 10);
  say("Guesses from a used-up network that use up an email's", "50", `${used.other}`, used.other === 0);
}

async function floodLimits(limits: Limit[]) {
  for (const { max, window, what, fresh } of limits) {
    const extra = Math.max(5, Math.ceil(max / 5));
    const { together, after, apart } = await inOneWindow(window, window > MINUTE ? 100 : 25, async () => {
      const [one, other] = await Promise.all([fresh(), fresh()]);
      const together = await Promise.all(times(max + extra, one));
      const after = await one(0);
      const apart: boolean[] = [];
      for (let i = 0; i < max + 3; i++) apart.push(await other(i));
      return { together, after, apart };
    });
    const burst = count(together, Boolean);
    const inTurn = apart.lastIndexOf(true) + 1;
    result(
      "Rate limits",
      what,
      `${max + extra} at once, then 1 more`,
      `${burst + Number(after)}`,
      burst === max && !after,
    );
    result(
      "Rate limits",
      what,
      `${max + 3} one after another`,
      `the first ${inTurn}`,
      count(apart, Boolean) === max && inTurn === max,
    );
  }
}

async function rateLimits() {
  checkCoverage();
  const { joinIp, ...open } = LIMITS;
  // Join-code guesses need a site that asks for one. Everything else runs with sign-up open, like the live site.
  await startSite({ SIGN_UP: "code" });
  await floodLimits([joinIp!]);
  await stopSite();
  await startSite({ SIGN_UP: "open" });
  await floodLimits(Object.values(open));

  // A right invite code after twenty wrong ones.
  const { member } = await inOneWindow(10 * MINUTE, 15, async () => {
    const s = await student();
    const { invite_code } = await newGroup(s.id);
    await Promise.all(times(20, () => s.act("/groups", "joinGroup", randomCode())));
    const joined = await s.act("/groups", "joinGroup", invite_code);
    return { member: joined.error !== DAY_LIMIT };
  });
  await sharedNetwork();
  result(
    "Groups",
    "Guessing invite codes: the right one, after 20 wrong ones",
    "1",
    member ? "1" : "0",
    !member,
  );

  // The limit has to let go again, too.
  const { fresh, max } = LIMITS.game!;
  const go = await inOneWindow(MINUTE, 15, async () => {
    const one = await fresh();
    await Promise.all(times(max + 5, one));
    return one;
  });
  await nextWindow(MINUTE);
  const again = await go(0);
  result("Rate limits", "A used-up minute ends", "1 in the next minute", again ? "1" : "0", again);
}

// 2. XP

const question = new Map(sample.units.flatMap((u) => u.questions).map((q) => [q.id, q]));
type Quiz = { id: string; questions: Question[]; orders: Record<string, string> };

async function startQuiz(s: Student, start: Record<string, string>): Promise<Quiz> {
  const { href } = (await s.act(PRACTICE, "startQuiz", start)) as { href: string };
  const id = /session=([\w-]+)/.exec(href)![1]!;
  const row = await rows(
    admin.from("activity_sessions").select("item_ids, choice_orders").eq("id", id).single(),
  );
  return {
    id,
    questions: (row.item_ids as string[]).map((q) => question.get(q)!),
    orders: row.choice_orders as Record<string, string>,
  };
}
const topicQuiz = (s: Student) => startQuiz(s, { kind: "topic_quiz", topic: `${U1}.1-1-salt-towns` });

function answer(s: Student, quiz: Quiz, q: Question, right = true) {
  const at = (quiz.orders[q.id] ?? "").indexOf(q.answer ?? "");
  const given =
    q.kind === "mcq"
      ? { choice: right ? at : (at + 1) % 4 }
      : q.kind === "numeric"
        ? { value: String(q.numeric!.value + (right ? 0 : 1e6)) }
        : { text: "A written answer" };
  return s.act(PRACTICE, "answerQuestion", { session: quiz.id, question: q.id, answer: given });
}
const finishQuiz = (s: Student, quiz: Quiz) => s.act(PRACTICE, "finishQuiz", quiz.id);
const paid = (replies: Reply[]) => replies.map((r) => (r.feedback as { xp: number } | undefined)?.xp ?? -1);

type Event = { amount: number; reason: string; ref: string };
const events = (s: Student) =>
  rows<Event[] | null>(admin.from("xp_events").select("amount, reason, ref").eq("user_id", s.id));
const xpOf = async (s: Student) => sum((await events(s)).map((e) => e.amount));

/** Waits for the next minute when a minute's limit runs out, the way a patient student would. */
async function patiently(call: () => Promise<Reply>): Promise<Reply> {
  for (;;) {
    const reply = await call();
    if (reply.error !== SLOW_DOWN) return reply;
    await nextWindow(MINUTE);
  }
}

type Dealt = { id: string; round: Round };
async function startGame(s: Student, game: string): Promise<Dealt> {
  const { session } = (await patiently(() => s.act(PLAY, "startGame", { unit: U1, game }))) as {
    session: string;
  };
  const row = await rows(admin.from("activity_sessions").select("choice_orders").eq("id", session).single());
  return { id: session, round: row.choice_orders.round as Round };
}
const finishGame = (s: Student, { id, round }: Dealt) =>
  patiently(() =>
    s.act(PLAY, "finishGame", {
      session: id,
      answer: "answer" in round && round.game !== "match" ? round.answer : [],
    }),
  );
const move = (s: Student, { id }: Dealt, a: number, b: number) =>
  s.act(PLAY, "playMove", { session: id, a, b });
/** Plays the first `n` moves, all right, no faster than the rules allow. */
async function playMoves(s: Student, dealt: Dealt, n: number) {
  const { round } = dealt;
  for (let i = 0; i < n; i++) {
    await sleep(320);
    await move(
      s,
      dealt,
      i,
      round.game === "match" ? round.answer[i]! : round.game === "recall" ? round.questions[i]!.answer : 0,
    );
  }
}
const gameXp = (reply: Reply) => (reply.result as { xp: number } | undefined)?.xp;

async function xpOnce() {
  const s = await student();
  const quiz = await topicQuiz(s);
  const [first, second, ...others] = quiz.questions as [Question, Question, ...Question[]];
  const same = await Promise.all(times(50, () => answer(s, quiz, first)));
  const saved = await rows(admin.from("attempts").select("id").eq("user_id", s.id));
  const xp = await xpOf(s);
  result(
    "XP",
    "One answer pays once",
    "the same answer 50 times at once",
    `${saved.length} saved, ${xp} XP`,
    saved.length === 1 && xp === 10 && paid(same).every((p) => p === 10),
  );

  await answer(s, quiz, second, false);
  const changed = await Promise.all(times(3, () => answer(s, quiz, second)));
  const stuck = changed.every((r) => (r.feedback as { correct: boolean }).correct === false);
  result(
    "XP",
    "A wrong answer can't be changed",
    "the right answer 3 times after a wrong one",
    `${(await xpOf(s)) - xp} XP`,
    stuck && (await xpOf(s)) === xp,
  );

  for (const q of others) await patiently(() => answer(s, quiz, q));
  const closed = await Promise.all(times(20, () => finishQuiz(s, quiz)));
  const [{ activities }] = await rows<[{ activities: number }]>(
    admin.from("daily_activity").select("activities").eq("user_id", s.id) as never,
  );
  const alike = new Set(closed.map((r) => JSON.stringify(r.results))).size === 1;
  result(
    "XP",
    "A quiz finishes once",
    "Finish 20 times at once",
    `${activities} counted`,
    activities === 1 && alike && !closed[0]!.error,
  );
}

async function xpTwoTabs() {
  const s = await student();
  // This topic has five questions, so both quizzes hold the same ones.
  const tabs = await Promise.all([topicQuiz(s), topicQuiz(s)]);
  await Promise.all(tabs.flatMap((quiz) => quiz.questions.map((q) => answer(s, quiz, q))));
  const xp = await xpOf(s);
  result(
    "XP",
    "No pay for a question answered right in the last 24 hours",
    "5 questions in two tabs at once",
    `${xp} XP`,
    xp === 50,
  );

  // Level-ups: reach Proficient, lose it, and reach it again.
  await Promise.all(tabs.map((quiz) => finishQuiz(s, quiz)));
  const run = async (right: boolean) => {
    const quiz = await topicQuiz(s);
    await Promise.all(quiz.questions.map((q) => patiently(() => answer(s, quiz, q, right))));
    await Promise.all(times(5, () => finishQuiz(s, quiz)));
  };
  for (const right of [true, true, false, true, true]) await run(right);
  const levels = (await events(s)).filter((e) => e.reason.startsWith("level_"));
  result(
    "XP",
    "A level-up pays once, ever",
    "Proficient reached, lost, and reached again",
    `${levels.length} of 25 XP`,
    levels.length === 1 && levels[0]!.amount === 25,
  );
  return s;
}

async function gameCaps() {
  const s = await student();
  const rounds = await Promise.all(times(6, () => startGame(s, "order")));
  await sleep(1900);
  const ends = await Promise.all(rounds.map((r) => finishGame(s, r)));
  const xp = await xpOf(s);
  result(
    "XP",
    "300 XP per game per day",
    "6 perfect rounds of 100, finished at once",
    `${xp} XP`,
    xp === 300 && sum(ends.map((r) => gameXp(r) ?? 0)) === 300,
  );

  const twice = await student();
  const round = await startGame(twice, "order");
  await sleep(1900);
  await Promise.all(times(15, () => finishGame(twice, round)));
  const once = await xpOf(twice);
  result("XP", "A round pays once", "Finish 15 times at once", `${once} XP`, once === 100);

  // On a busy computer "right away" can take longer than 1.8 seconds, which proves nothing, so it tries again.
  const hasty = await student();
  for (let tries = 0; ; tries++) {
    if (tries === 5) throw new Error("Couldn't finish a round in 1.7 seconds. Is this computer very busy?");
    const began = Date.now();
    const end = await finishGame(hasty, await startGame(hasty, "order"));
    if (Date.now() - began > 1700) continue;
    const refused = !!end.error?.startsWith("That was too fast");
    result(
      "XP",
      "Order it: 300 ms an item at the least",
      "a perfect round, finished right away",
      `${await xpOf(hasty)} XP`,
      refused && (await xpOf(hasty)) === 0,
    );
    break;
  }

  const fast = await student();
  const recall = await startGame(fast, "recall");
  if (recall.round.game !== "recall") throw new Error("wrong game");
  const { questions } = recall.round;
  await sleep(320);
  const burst = await Promise.all(times(15, (i) => move(fast, recall, i, questions[i]!.answer)));
  const kept = async () =>
    (await rows(admin.from("activity_sessions").select("choice_orders").eq("id", recall.id).single()))
      .choice_orders.round.moves.length as number;
  const afterBurst = await kept();
  result(
    "XP",
    "Speed recall: 300 ms an answer at the least",
    "15 right answers at once",
    `${afterBurst}`,
    afterBurst === 1 && count(burst, (r) => r.correct === true) === 1,
  );
  let sent = 0;
  for (const end = Date.now() + 3000; Date.now() < end && sent < 40; sent++) {
    const next = await kept();
    await move(fast, recall, next, questions[next]!.answer);
  }
  const inThree = (await kept()) - afterBurst;
  result(
    "XP",
    "Speed recall: 300 ms an answer at the least",
    `${sent} answers in 3 seconds, one after another`,
    `${inThree}`,
    inThree >= 1 && inThree <= 11,
  );

  const best = await student();
  const long = await startGame(best, "recall");
  await playMoves(best, long, 15);
  const end = await finishGame(best, long);
  const { worth, score } = end.result as { worth: number; score: number };
  result(
    "XP",
    "100 XP per round",
    `Speed recall, a score of ${score}`,
    `${await xpOf(best)} XP`,
    score > 200 && worth === 100 && (await xpOf(best)) === 100,
  );

  // A round opened long ago. Moving the start back stands in for waiting out the clock.
  const slow = await student();
  const old = await startGame(slow, "recall");
  await playMoves(slow, old, 3);
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  await rows(
    admin
      .from("activity_sessions")
      .update({ started_at: ago(66_000), expires_at: ago(1000) })
      .eq("id", old.id),
  );
  const late = [await finishGame(slow, old), await move(slow, old, 3, 0)];
  result(
    "XP",
    "Nothing counts after the time limit and 5 more seconds",
    "a move and a finish, 66 seconds into a 60-second round",
    `${await xpOf(slow)} XP`,
    late.every((r) => r.error) && (await xpOf(slow)) === 0,
  );
}

async function dailyCap() {
  const s = await student();
  // Three full rounds of each game are worth up to 1,200. The course challenge then goes over the top.
  await nextWindow(MINUTE);
  const recall = await Promise.all(times(3, () => startGame(s, "recall")));
  await Promise.all(recall.map((r) => playMoves(s, r, 14)));
  await Promise.all(recall.map((r) => finishGame(s, r)));
  const placed = await Promise.all([
    ...times(3, () => startGame(s, "order")),
    ...times(3, () => startGame(s, "sort")),
  ]);
  await sleep(3200);
  await Promise.all(placed.map((r) => finishGame(s, r)));
  await nextWindow(MINUTE);
  const match = await Promise.all(times(3, () => startGame(s, "match")));
  await Promise.all(match.map((r) => playMoves(s, r, 6)));
  await Promise.all(match.map((r) => finishGame(s, r)));
  const before = await xpOf(s);

  const quiz = await startQuiz(s, { kind: "course_challenge", course: COURSE });
  const graded = quiz.questions.filter((q) => q.kind !== "frq");
  const replies = await Promise.all(graded.map((q) => answer(s, quiz, q)));
  const all = await events(s);
  const total = sum(all.map((e) => e.amount));
  const worth = before + 20 * graded.length;
  result(
    "XP",
    "1,500 XP a day",
    `${worth.toLocaleString("en-US")} XP of right answers and games, the last ${graded.length} at once`,
    `${total.toLocaleString("en-US")} XP`,
    worth > 1500 && total === 1500,
  );
  result(
    "XP",
    "What each reply says was earned",
    `${graded.length} answers`,
    `${sum(paid(replies))} XP`,
    sum(paid(replies)) === 1500 - before,
  );
  const attempts = await rows(admin.from("attempts").select("id").eq("session_id", quiz.id));
  result(
    "XP",
    "Past the cap, answers still count for practice",
    `${graded.length} answers`,
    `${attempts.length} saved`,
    attempts.length === graded.length,
  );
  for (const game of ["recall", "match", "order", "sort"]) {
    const earned = sum(all.filter((e) => e.reason === `game_${game}`).map((e) => e.amount));
    if (earned > 300) result("XP", "300 XP per game per day", game, `${earned} XP`, false);
  }
  return s;
}

const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
/** Compares the ledger with every page that shows a student their XP. */
async function xpOnPages(s: Student) {
  const total = await xpOf(s);
  const group = await newGroup(s.id);
  await rows(admin.from("group_members").insert({ group_id: group.id, user_id: s.id }));
  const open = async (path: string) => {
    const { status, text } = await send(path, { headers: { cookie: s.cookie } });
    if (status !== 200) throw new Error(`${path} answered ${status}`);
    return text;
  };
  const number = (text?: string) => Number(text?.replaceAll(",", "") ?? NaN);
  const board = async (path: string) => {
    const row = (await open(path))
      .split("<tr")
      .find((r) => r.includes(`aria-current="true"`) && r.includes(s.nickname));
    return number(/([\d,]+) *$/.exec(words(row?.split("</tr>")[0] ?? "").trim())?.[1]);
  };
  const exported = JSON.parse(await open("/api/export")) as {
    xp_events: Event[];
    daily_activity: { xp: number }[];
  };
  const shown = {
    Home: number(/ XP ([\d,]+) Rank /.exec(words(await open("/")))?.[1]),
    "Leaderboard, this week": await board("/leaderboard"),
    "Leaderboard, all time": await board("/leaderboard?period=all"),
    "Leaderboard, one course": await board(`/leaderboard?course=${COURSE}`),
    "Group leaderboard": await board(`/groups/${group.id}`),
    "Group total": number(
      /Together this week: ([\d,]+) XP/.exec(words(await open(`/groups/${group.id}`)))?.[1],
    ),
    "Downloaded data": sum(exported.xp_events.map((e) => e.amount)),
    "Daily total": sum(exported.daily_activity.map((d) => d.xp)),
  };
  const wrong = Object.entries(shown).filter(([, xp]) => xp !== total);
  result(
    "XP",
    "Pages show the same total as xp_events",
    `${Object.keys(shown).length} places, ${total.toLocaleString("en-US")} XP`,
    wrong.map(([k, v]) => `${k}: ${v}`).join(", ") || "all the same",
    !wrong.length && total > 0,
  );
}

// 3. Study time

const beat = (s: Student, unit: string, init: RequestInit & { duplex?: "half" } = {}) =>
  send("/api/heartbeat", {
    method: "POST",
    body: JSON.stringify({ unit, tab: "learn", beat: true }),
    ...init,
    headers: { cookie: s.cookie, origin: SITE },
  });
const studied = async (s: Student) =>
  sum(
    (await rows(admin.from("study_time").select("seconds").eq("user_id", s.id))).map(
      (r) => r.seconds as number,
    ),
  );

async function studyTime() {
  const s = await student();
  const began = Date.now();
  await Promise.all(times(60, (i) => beat(s, i % 2 ? U1 : U2)));
  const first = await studied(s);
  result(
    "Study time",
    "A beat is worth 30 seconds at the most, whatever the unit",
    "60 beats at once, in 2 units",
    `${first} seconds`,
    first === 30,
  );
  let sent = 0;
  // Slow enough to stay under 300 requests a minute. Past that the site drops every beat, and this proves nothing.
  while (Date.now() - began < 20_000) {
    await beat(s, sent++ % 2 ? U1 : U2);
    await sleep(250);
  }
  const early = (await studied(s)) - first;
  result(
    "Study time",
    "Beats less than 25 seconds apart are ignored",
    `${sent} beats in 20 seconds`,
    `${early} seconds`,
    early === 0,
  );
  while (Date.now() - began < 58_000) {
    await Promise.all([beat(s, U1), beat(s, U2)]);
    sent += 2;
    await sleep(1000);
  }
  const real = Math.ceil((Date.now() - began) / 1000);
  const total = await studied(s);
  result(
    "Study time",
    "No more time than really passed, plus the first 30 seconds",
    `${sent + 60} beats in ${real} seconds`,
    `${total} seconds`,
    total >= 75 && total <= real + 30,
  );

  const full = await student();
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const earlier = () => new Date(Date.now() - 60_000).toISOString();
  // Stands in for almost four hours of studying.
  await rows(
    admin.from("study_time").insert({
      user_id: full.id,
      unit_id: U1,
      course_id: COURSE,
      day,
      seconds: 14_380,
      last_beat_at: earlier(),
    }),
  );
  for (let i = 0; i < 3; i++) {
    await Promise.all(times(20, (n) => beat(full, n % 2 ? U1 : U2)));
    await rows(admin.from("study_time").update({ last_beat_at: earlier() }).eq("user_id", full.id));
  }
  const most = await studied(full);
  result(
    "Study time",
    "4 hours a day across every unit",
    "60 beats, starting 20 seconds short of 4 hours",
    `${most} seconds`,
    most === 14_400,
  );
}

// 4. Community

const NAMES =
  "ash birch cedar elm fir hazel juniper larch maple oak pine rowan spruce willow yew alder aspen beech holly linden myrtle olive poplar walnut".split(
    " ",
  );
const say = (
  s: Student,
  i: number,
  parent: number | null = null,
  body = `The ${NAMES[i % NAMES.length]} example ${parent ? "in this reply " : ""}helped me most`,
) => s.act(COMMUNITY, "postComment", { unit: U2, topic: null, parent, kind: "general", body });
type Comment = { id: number; status: string; body: string; parent_id: number | null };
const commentsBy = (s: Student) =>
  rows<Comment[] | null>(
    admin.from("comments").select("id, status, body, parent_id").eq("user_id", s.id).order("id"),
  );
const ok = (replies: Reply[]) => count(replies, (r) => !r.error);
const backdate = (s: Student, ms: number) =>
  rows(
    admin
      .from("comments")
      .update({ created_at: new Date(Date.now() - ms).toISOString() })
      .eq("user_id", s.id),
  );

async function posting() {
  const s = await student();
  const burst = await Promise.all(times(15, (i) => say(s, i)));
  const began = Date.now();
  const [top] = (await commentsBy(s)) as [Comment];
  result(
    "Community",
    "20 seconds between posts",
    "15 comments at once",
    `${ok(burst)}`,
    ok(burst) === 1 && (await commentsBy(s)).length === 1,
  );
  const soon: Reply[] = [];
  for (let i = 0; Date.now() - began < 18_000; i++) {
    soon.push(await say(s, i, i % 2 ? top.id : null));
    await sleep(1000);
  }
  await sleep(20_500 - (Date.now() - began));
  const then = await Promise.all(times(10, (i) => say(s, i, i % 2 ? top.id : null)));
  result(
    "Community",
    "20 seconds between posts, comments and replies together",
    `${soon.length} over the next 18 seconds, then 10 at once after 20`,
    `${ok(soon)}, then ${ok(then)}`,
    ok(soon) === 0 && ok(then) === 1,
  );

  // The daily limits. Moving earlier posts back 21 seconds stands in for waiting between them.
  for (const [what, max, parent] of [
    ["10 comments a day", 10, false],
    ["20 replies a day", 20, true],
  ] as const) {
    const author = await student();
    let sent = 0;
    for (; sent < max - 1; sent++) {
      await say(author, sent, parent ? top.id : null);
      await backdate(author, 21_000);
    }
    const last = await Promise.all(times(8, (i) => say(author, sent + i, parent ? top.id : null)));
    await backdate(author, 21_000);
    const over = await Promise.all(times(3, (i) => say(author, sent + 8 + i, parent ? top.id : null)));
    const posted = await commentsBy(author);
    const message = over.every((r) => r.error?.includes("today, which is the limit"));
    result(
      "Community",
      what,
      `${max + 10}, the last ones at once`,
      `${posted.length}`,
      posted.length === max && ok(last) === 1 && message,
    );
    await author.act(COMMUNITY, "deleteComment", posted[0]!.id);
    const again = await say(author, 23, parent ? top.id : null);
    result(
      "Community",
      `${what}, after deleting one`,
      "1 more",
      again.error ? "0" : "1",
      !!again.error?.includes("today, which is the limit"),
    );
  }

  const twin = await student();
  await say(twin, 0, null, "The very same words");
  await backdate(twin, 21_000);
  const copy = await say(twin, 0, null, "THE very same words");
  result(
    "Community",
    "The same text twice in 10 minutes",
    "1 copy",
    copy.error ? "0" : "1",
    !!copy.error?.startsWith("You just posted that"),
  );
}

async function moderation() {
  const [author, ...others] = (await Promise.all(times(5, () => student()))) as [Student, ...Student[]];
  const [a, b, c, d] = others as [Student, Student, Student, Student];
  for (const i of [0, 1]) {
    await say(author, i);
    await backdate(author, 21_000);
  }
  const [first, second] = (await commentsBy(author)) as [Comment, Comment];
  const votes = async () =>
    (await rows(admin.from("comment_votes").select("user_id").eq("comment_id", first.id))).length;
  await Promise.all([
    ...times(40, () => a.act(COMMUNITY, "voteHelpful", first.id, true)),
    ...times(10, () => author.act(COMMUNITY, "voteHelpful", first.id, true)),
  ]);
  const cast = await votes();
  result(
    "Community",
    "One Helpful vote each, and none for your own comment",
    "40 from one student and 10 from the author, at once",
    `${cast}`,
    cast === 1,
  );

  const report = (s: Student, id: number) =>
    s.act(COMMUNITY, "reportComment", { id, reason: "spam", note: "" });
  const status = async (id: number) =>
    (await rows(admin.from("comments").select("status").eq("id", id).single())).status as string;
  await Promise.all([...times(10, () => report(a, first.id)), ...times(5, () => report(author, first.id))]);
  const alone = await status(first.id);
  await Promise.all(times(5, () => report(b, first.id)));
  const pair = await status(first.id);
  result(
    "Community",
    "Fewer than 3 students can't hide a comment",
    "15 reports from one student and the author, then 5 from a second",
    `${alone}, then ${pair}`,
    alone === "visible" && pair === "visible",
  );
  await Promise.all([a, b, c, d].map((s) => report(s, second.id)));
  await report(c, first.id);
  const hidden = [await status(first.id), await status(second.id)];
  const logged = await rows(
    admin
      .from("moderation_log")
      .select("id")
      .eq("action", "auto_hide")
      .in(
        "target",
        [first, second].map((x) => `comment:${x.id}`),
      ),
  );
  result(
    "Community",
    "3 different students hide a comment, once",
    "a third report on one comment, and 4 at once on another",
    `${hidden.join(" and ")}, logged ${logged.length} times`,
    hidden.every((s) => s === "hidden") && logged.length === 2,
  );

  const writer = await student();
  await say(writer, 0);
  const [mine] = (await commentsBy(writer)) as [Comment];
  const edit = (body: string) => writer.act(COMMUNITY, "editComment", mine.id, body);
  await backdate(writer, 14.5 * MINUTE * 1000);
  const inTime = await edit("Edited in time");
  await backdate(writer, 15 * MINUTE * 1000 + 1000);
  const late = await Promise.all(times(10, (i) => edit(`Edited too late, ${NAMES[i]}`)));
  const body = (await commentsBy(writer))[0]!.body;
  result(
    "Community",
    "Edits close after 15 minutes",
    "1 at 14:30, then 10 at once at 15:01",
    `${ok([inTime])}, then ${ok(late)}`,
    !inTime.error && ok(late) === 0 && body === "Edited in time",
  );
}

// 5. Groups

const newGroup = (owner: string) =>
  rows<{ id: string; invite_code: string } | null>(
    admin
      .from("groups")
      .insert({ name: "Spam group", owner_id: owner, invite_code: randomCode() })
      .select("id, invite_code")
      .single(),
  );
const joinAll = (group: { id: string }, ids: string[]) =>
  rows(admin.from("group_members").insert(ids.map((user_id) => ({ group_id: group.id, user_id }))));
const members = async (column: "group_id" | "user_id", id: string) =>
  (await rows(admin.from("group_members").select("group_id").eq(column, id))).length;

async function groups() {
  const joiners = await Promise.all(times(10, () => student()));
  const filler: string[] = [];
  for (let i = 0; i < 25; i++) filler.push(await bystander());
  const group = await newGroup(filler[0]!);
  await joinAll(group, filler);
  const joins = await Promise.all(joiners.map((s) => s.act("/groups", "joinGroup", group.invite_code)));
  const full = count(joins, (r) => !!r.error?.startsWith("That group is full"));
  result(
    "Groups",
    "30 members",
    "10 students joining a group of 25 at once",
    `${ok(joins)}, making ${await members("group_id", group.id)}`,
    ok(joins) === 5 && full === 5 && (await members("group_id", group.id)) === 30,
  );

  const s = joiners[0]!;
  await rows(admin.from("group_members").delete().eq("user_id", s.id));
  const all = await Promise.all(times(27, () => newGroup(filler[0]!)));
  for (const g of all.slice(0, 15)) await joinAll(g, [s.id]);
  const replies = await Promise.all([
    ...all.slice(15).map((g) => s.act("/groups", "joinGroup", g.invite_code)),
    ...times(3, (i) => s.act("/groups", "createGroup", `Spam group ${i}`)),
  ]);
  const now = await members("user_id", s.id);
  result(
    "Groups",
    "20 groups per student",
    "12 joins and 3 new groups at once, already in 15",
    `${ok(replies)}, making ${now}`,
    ok(replies) === 5 && now === 20,
  );
}

// 6. Very large and broken requests

const LEAK =
  /node_modules|\.next\/|\/Users\/|\/var\/task|webpack|\bat \S+ \(|postgres|supabase|PGRST|SyntaxError|TypeError|RangeError|ZodError|stack/i;
/** A refusal says no in a few words, or in Next's error line, which holds only a number to look up in the server log. */
const refused = ({ status, text }: Sent) =>
  status >= 400
    ? text.length < 200 && !LEAK.test(text)
    : status === 204 || !!replyIn({ status, text, headers: new Headers() }).error;

const PAGES: Record<string, string> = {
  "practice.ts": PRACTICE,
  "play.ts": PLAY,
  "community.ts": COMMUNITY,
  "groups.ts": "/groups",
  "flashcards.ts": `${PRACTICE}/flashcards`,
  "learn.ts": `/c/${COURSE}/u1/learn/1-1-salt-towns`,
  "account.ts": "/settings",
  "sign-in.ts": "/sign-in",
};

async function brokenRequests() {
  const s = await student();
  const x = (n: number) => "x".repeat(n);
  const multipart = (boundary = "") => `multipart/form-data${boundary}`;
  const bodies: [string, BodyInit, string?][] = [
    ["900 KB of text", JSON.stringify([x(900_000)])],
    ["3 MB of text", JSON.stringify([x(3_000_000)])],
    ["30 MB of text", x(30_000_000)],
    ["nothing", ""],
    ["half a list", '[{"a":'],
    ["a list 200,000 deep", "[".repeat(200_000) + "]".repeat(200_000)],
    ["a reference to nothing", '["$1"]'],
    ["a fake function", '["$F1"]'],
    ["a fake promise", '[{"then":"$1:constructor","__proto__":{"a":1}}]'],
    ["a broken form", "--x\r\nnope", multipart("; boundary=x")],
    ["a form with no boundary", "nope", multipart()],
  ];
  const errorsBefore = serverErrors();
  const answers = await Promise.all(
    bodies.map(([, body, type]) => post("/settings", "sendFeedback", body, s, type)),
  );
  const bad = bodies.filter((_, i) => !refused(answers[i]!)).map(([name]) => name);
  const saved = await rows(admin.from("feedback").select("id").eq("user_id", s.id));
  result(
    "Broken requests",
    "A plain refusal and no stack trace",
    `${bodies.length} broken or huge Server Action bodies at once`,
    bad.join(", ") || "none",
    !bad.length && !saved.length,
  );

  const unknown = await Promise.all(
    ["00".repeat(21), "../../etc/passwd", x(5000)].map((id) =>
      send("/settings", {
        method: "POST",
        body: "[]",
        headers: { "next-action": id, cookie: s.cookie, origin: SITE },
      }),
    ),
  );
  result(
    "Broken requests",
    "Made-up action ids",
    "3",
    unknown.map((r) => r.status).join(", "),
    unknown.every((r) => r.status >= 400 && r.text.length < 200 && !LEAK.test(r.text)),
  );

  // The heartbeat route reads its own body, so it has its own limit of 500 bytes.
  const valid = JSON.stringify({ unit: U2, tab: "play", beat: true });
  const chunks = (n: number) => {
    let i = 0;
    return new ReadableStream({
      pull(to) {
        if (i++ < n) return to.enqueue(new Uint8Array(65_536).fill(32));
        to.enqueue(new TextEncoder().encode(valid));
        to.close();
      },
    });
  };
  const beats = await Promise.all([
    beat(s, U1, { body: valid + " ".repeat(1_000_000) }),
    beat(s, U1, { body: chunks(1), duplex: "half" }),
    beat(s, U1, { body: chunks(128), duplex: "half" }),
  ]);
  result(
    "Broken requests",
    "Heartbeats over 500 bytes",
    "1 MB, then 64 KB and 8 MB that don't say how long they are",
    beats.map((r) => r.status).join(", "),
    beats.every((r) => r.status === 413) && (await studied(s)) === 0,
  );
  const odd = await Promise.all(
    ['{"unit":', "", "[".repeat(400), "null", '{"unit":5,"tab":"x","beat":"y"}'].map((body) =>
      beat(s, U1, { body }),
    ),
  );
  result(
    "Broken requests",
    "Heartbeats that make no sense",
    `${odd.length}`,
    `${await studied(s)} seconds`,
    odd.every((r) => r.status === 204) && (await studied(s)) === 0,
  );

  // Every action a student can call, with arguments of every wrong kind. The app should answer, not throw.
  const LEAVES = ["signOut", "signOutEverywhere", "deleteAccount"];
  const skip = new Set(LEAVES);
  const actions = [...actionIds().keys()].filter((name) => !skip.has(name) && sourceOf(name) in PAGES);
  const arguments_ = [
    [],
    [null, null],
    [{}, {}],
    [-1, "x"],
    [[[]], 1e308],
    ["\ud800\u0000", "\udfff"],
    [x(5000), x(5000)],
    [{ id: -1, body: 0, unit: "__proto__", session: "'; --", kind: "constructor" }],
  ];
  const thrown: string[] = [];
  let sent = 0;
  for (const name of actions) {
    // A new student for each batch keeps the daily limits from answering first.
    if (sent % 5 === 0) Object.assign(s, await student());
    sent++;
    const replies = await Promise.all(
      arguments_.map((args) => post(PAGES[sourceOf(name)]!, name, JSON.stringify(args), s)),
    );
    if (
      replies.some(
        (r) =>
          ![200, 303].includes(r.status) ||
          LEAK.test(r.text.split("\n").slice(0, 3).join("\n").slice(0, 400)),
      )
    )
      thrown.push(name);
  }
  // Half of an emoji is text that the database can't store.
  const half = "Half an emoji \ud83d here";
  Object.assign(s, await student());
  const texts = await Promise.all(
    [
      s.act("/groups", "createGroup", half),
      s.act("/settings", "sendFeedback", half),
      s.act(COMMUNITY, "postComment", { unit: U2, topic: null, parent: null, kind: "general", body: half }),
    ].map((call) =>
      call.then(
        (r) => r.error ?? "",
        () => "threw",
      ),
    ),
  );
  result(
    "Broken requests",
    "Wrong arguments",
    `${actions.length * arguments_.length} calls, to ${actions.length} actions`,
    thrown.length ? `an error thrown by ${thrown.join(", ")}` : "none threw",
    !thrown.length && actions.length >= 20,
  );
  const kept = await rows(admin.from("comments").select("body").eq("user_id", s.id));
  result(
    "Broken requests",
    "Half of an emoji in a group name, feedback, and a comment",
    "3",
    texts.map((t) => t || "saved without it").join(", "),
    texts.every((t) => !t) && (kept as { body: string }[]).map((c) => c.body).join() === "Half an emoji here",
  );

  const alive =
    (await send("/sign-in")).status === 200 &&
    !(await s.act("/groups", "joinGroup", randomCode())).error?.includes("signed out");
  result(
    "Broken requests",
    "The same server still answers",
    "1",
    alive && serverRunning() ? "1" : "0",
    alive && serverRunning(),
  );
  return errorsBefore;
}

const sources = new Map<string, string>();
/** Which file in app/actions an action comes from. */
function sourceOf(name: string): string {
  if (!sources.size)
    for (const file of [...Object.keys(PAGES), "admin.ts"])
      for (const [, action] of readFileSync(`app/actions/${file}`, "utf8").matchAll(
        /^export async function (\w+)/gm,
      ))
        sources.set(action!, file);
  return sources.get(name) ?? "";
}

// Run

let cleaning: Promise<string[]> | undefined;
const clean = () => (cleaning ??= cleanUp(Object.keys(LIMITS)));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.once(signal, () => {
    void stopSite()
      .then(clean)
      .finally(() => process.exit(130));
  });

const started = Date.now();
let finished = false;
try {
  setClock();
  await avoidMidnight(12);
  console.log(`Testing the build at ${SITE}. This takes a few minutes.\n`);
  await rateLimits();
  // These spend most of their time waiting, so they wait together.
  const sections = await Promise.allSettled([
    xpTwoTabs(),
    dailyCap(),
    xpOnce(),
    gameCaps(),
    studyTime(),
    posting(),
    moderation(),
    groups(),
  ]);
  const stopped = sections.find((s) => s.status === "rejected");
  if (stopped) throw stopped.reason;
  for (const s of sections.slice(0, 2)) if (s.status === "fulfilled") await xpOnPages(s.value as Student);
  const unexpected = await brokenRequests();
  result(
    "Server",
    "No errors logged before the broken requests",
    "every request above them",
    `${unexpected}`,
    unexpected === 0,
  );
  finished = true;
} catch (error) {
  console.error(error);
  console.error(
    serverLog()
      .split("\n")
      .filter((l) => l.startsWith("⨯"))
      .slice(-10)
      .join("\n"),
  );
  process.exitCode = 1;
} finally {
  await stopSite();
  const left = await clean();
  result(
    "Clean-up",
    "Nothing the test made is left",
    "every table",
    left.join(", ") || "nothing left",
    !left.length,
  );
}
printReport();
const failed = failures();
console.log(
  `\n${failed ? `${failed} FAILED` : finished ? "Every limit held" : "STOPPED EARLY, so some limits weren't tested"}, in ${Math.round((Date.now() - started) / 1000)} seconds.`,
);
if (failed) process.exitCode = 1;
