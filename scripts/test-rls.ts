// Tries to break the database rules as a signed-out visitor, as two students, and as an admin.
import { execFileSync } from "node:child_process";
import { admin, anon, makeUser, removeUser } from "../tests/support/local";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else {
    failed++;
    console.error(`FAIL  ${name}`, detail ?? "");
  }
}

const container = "supabase_db_grade-aplus";
const sql = (query: string) =>
  execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-Atc", query]).toString().trim();

const tables = sql("select tablename from pg_tables where schemaname='public' order by 1").split("\n");
const functions = sql(
  "select proname || '|' || coalesce(array_to_string(proargnames[1:pronargs], ','), '') from pg_proc where pronamespace='public'::regnamespace and prorettype <> 'trigger'::regtype order by 1",
)
  .split("\n")
  .map((line) => line.split("|") as [string, string]);
const STUDENT_FUNCTIONS = ["get_unit_state", "get_course_state", "get_home_state", "is_group_member"];
const UUID = "00000000-0000-0000-0000-000000000000";
const argFor = (name: string) =>
  /user|admin|session|group$/.test(name)
    ? UUID
    : /^p_(comment|parent|report|id|max|limit|lim|offset|days|amount|xp|score|window_seconds)$/.test(name)
      ? 1
      : /correct|active|on$|track/.test(name)
        ? true
        : /levels|response|result|^event$/.test(name)
          ? {}
          : "x";

// Structure
check(
  "RLS is on for every table",
  sql(
    "select count(*) from pg_tables t join pg_class c on c.relname=t.tablename and c.relnamespace='public'::regnamespace where t.schemaname='public' and not c.relrowsecurity",
  ) === "0",
);
check(
  "every security definer function pins search_path",
  sql(
    "select count(*) from pg_proc where pronamespace='public'::regnamespace and prosecdef and not coalesce(proconfig::text,'') like '%search_path=%'",
  ) === "0",
);
const callable = (role: string) =>
  sql(
    `select coalesce(string_agg(distinct proname, ',' order by proname), '') from pg_proc where pronamespace='public'::regnamespace and has_function_privilege('${role}', oid, 'execute')`,
  );
check(
  "students can execute only the four state functions",
  callable("authenticated") === [...STUDENT_FUNCTIONS].sort().join(","),
  callable("authenticated"),
);
check("anon can execute nothing", callable("anon") === "", callable("anon"));
check(
  "anon has no table grants",
  sql(
    "select count(*) from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','PUBLIC')",
  ) === "0",
);
check(
  "only the active-announcement policy ignores ownership",
  sql(
    "select string_agg(tablename, ',') from pg_policies where schemaname='public' and coalesce(qual,'')||coalesce(with_check,'') not like '%auth.uid()%' and tablename <> 'groups'",
  ) === "announcements",
);

const a = await makeUser("alice");
const b = await makeUser("bob");
const hidden = await makeUser("hidden", { visible: false });
const boss = await makeUser("boss", { role: "admin" });

try {
  // Sign-up rules
  for (const email of [
    "x@gmail.com",
    "x@bcp.org.evil.com",
    "x@sub.bcp.org",
    "x@notbcp.org",
    "bcp.org@evil.com",
    "x+alt@bcp.org",
  ]) {
    const viaAdmin = await admin.auth.admin.createUser({ email, email_confirm: true });
    check(`rejects ${email} (admin API)`, !!viaAdmin.error);
  }
  const change = await admin.auth.admin.updateUserById(a.id, {
    email: "alice@gmail.com",
    email_confirm: true,
  });
  check("an existing account can't move to another domain", !!change.error);

  // Seed rows for B
  const now = new Date().toISOString();
  const session = await admin
    .from("activity_sessions")
    .insert({
      user_id: b.id,
      kind: "game",
      ref: "match",
      item_ids: ["q1"],
      choice_orders: { secret: "answers" },
      expires_at: now,
    })
    .select("id")
    .single();
  const seeds: [string, object][] = [
    ["enrollments", { user_id: b.id, course_id: "c" }],
    ["topic_reviewed", { user_id: b.id, topic_id: "c.u.t" }],
    [
      "topic_mastery",
      { user_id: b.id, topic_id: "c.u.t", unit_id: "c.u", course_id: "c", level: "proficient" },
    ],
    [
      "attempts",
      { user_id: b.id, session_id: session.data!.id, question_id: "q1", topic_id: "c.u.t", correct: true },
    ],
    ["mistakes", { user_id: b.id, question_id: "q1", unit_id: "c.u", course_id: "c" }],
    ["card_state", { user_id: b.id, card_id: "k", unit_id: "c.u", course_id: "c" }],
    ["stars", { user_id: b.id, kind: "card", item_id: "k", unit_id: "c.u", course_id: "c" }],
    ["xp_events", { user_id: b.id, amount: 10, reason: "t", course_id: "c" }],
    ["xp_events", { user_id: hidden.id, amount: 90, reason: "t", course_id: "c" }],
    [
      "study_time",
      {
        user_id: b.id,
        unit_id: "c.u",
        course_id: "c",
        day: now.slice(0, 10),
        seconds: 60,
        last_beat_at: now,
      },
    ],
    [
      "study_time",
      {
        user_id: hidden.id,
        unit_id: "c.u",
        course_id: "c",
        day: now.slice(0, 10),
        seconds: 600,
        last_beat_at: now,
      },
    ],
    ["daily_activity", { user_id: b.id, day: now.slice(0, 10), xp: 10 }],
    ["comments", { user_id: b.id, course_id: "c", unit_id: "c.u", kind: "tip", body: "hello" }],
    ["reports", { user_id: b.id, target_id: "t", kind: "typo" }],
    ["feedback", { user_id: b.id, message: "hi" }],
    ["moderation_log", { action: "t", target: "t" }],
    ["announcements", { title: "Off", active: false }],
  ];
  for (const [table, row] of seeds) {
    const { error } = await admin.from(table).insert(row);
    check(`seed ${table}`, !error, error?.message);
  }
  const group = await admin.rpc("create_group", { p_user: b.id, p_name: "Bobs" });

  // Signed out
  const visitor = anon();
  for (const t of tables) {
    const read = await visitor.from(t).select("*").limit(1);
    check(`anon can't read ${t}`, !!read.error || read.data.length === 0);
    check(`anon can't insert ${t}`, !!(await visitor.from(t).insert({})).error);
  }
  for (const [name, args] of functions) {
    const params = Object.fromEntries(
      args
        .split(",")
        .filter(Boolean)
        .map((x) => [x, argFor(x)]),
    );
    const asAnon = await visitor.rpc(name, params);
    check(`anon can't call ${name}`, !!asAnon.error, asAnon.data);
    if (STUDENT_FUNCTIONS.includes(name)) continue;
    const asStudent = await a.client.rpc(name, params);
    check(`student can't call ${name}`, asStudent.error?.code === "42501", asStudent.error ?? asStudent.data);
  }

  // Student A against student B
  for (const t of tables) {
    const key =
      t === "profiles"
        ? "id"
        : t === "groups"
          ? "owner_id"
          : ["rate_limits", "moderation_log", "announcements", "carried_mutes", "class_requests"].includes(t)
            ? null
            : "user_id";
    const columns =
      t === "groups"
        ? "id,owner_id"
        : t === "activity_sessions"
          ? "id,user_id"
          : t === "announcements"
            ? "id,active"
            : "*";
    const all = await a.client.from(t).select(columns);
    const rows = (all.data ?? []) as unknown as Record<string, unknown>[];
    check(
      `A sees no one else's ${t}`,
      !!all.error || rows.every((r) => (key ? r[key] === a.id : t === "announcements" && r.active)),
      rows,
    );
    if (key) {
      const upd = await a.client
        .from(t)
        .update({ [key]: a.id })
        .eq(key, b.id)
        .select(key);
      check(`A can't update B's ${t}`, !!upd.error || upd.data.length === 0);
      const del = await a.client.from(t).delete().eq(key, b.id).select(key);
      check(`A can't delete B's ${t}`, !!del.error || del.data.length === 0);
    }
  }
  for (const t of ["enrollments", "topic_reviewed", "card_state"]) {
    const extra: Record<string, string> =
      t === "enrollments"
        ? { course_id: "z" }
        : t === "topic_reviewed"
          ? { topic_id: "z" }
          : { card_id: "z", unit_id: "u", course_id: "c" };
    check(`A can't insert ${t} as B`, !!(await a.client.from(t).insert({ user_id: b.id, ...extra })).error);
    check(`A can insert own ${t}`, !(await a.client.from(t).insert(extra)).error);
  }
  const serverOnly: [string, object][] = [
    ["xp_events", { amount: 500, reason: "cheat" }],
    ["attempts", { session_id: session.data!.id, question_id: "q", topic_id: "t", correct: true }],
    ["topic_mastery", { topic_id: "t", unit_id: "u", course_id: "c", level: "mastered" }],
    ["study_time", { unit_id: "u", course_id: "c", day: now.slice(0, 10), seconds: 9999 }],
    ["daily_activity", { day: now.slice(0, 10), xp: 1500 }],
    ["mistakes", { question_id: "q", unit_id: "u", course_id: "c" }],
    ["activity_sessions", { kind: "game", ref: "match", expires_at: now }],
    ["comments", { course_id: "c", unit_id: "u", kind: "tip", body: "x" }],
    ["reports", { target_id: "t", kind: "typo" }],
    ["feedback", { message: "x" }],
    ["stars", { kind: "card", item_id: "z", unit_id: "u", course_id: "c" }],
    ["class_request_votes", { request_id: 1, name: "AP Latin" }],
  ];
  for (const [t, row] of serverOnly)
    check(
      `A can't insert own ${t} directly`,
      !!(await a.client.from(t).insert({ user_id: a.id, ...row })).error,
    );
  const stars = b.client.from("stars");
  check("B can read their own stars", (await stars.select("item_id")).data?.length === 1);
  check(
    "B can't change own stars directly",
    !!(await stars.update({ item_id: "z" }).eq("user_id", b.id)).error,
  );
  const star = (item: string, on: boolean) =>
    admin.rpc("set_star", {
      ...{ p_user: b.id, p_kind: "question", p_item: item, p_unit: "c.u", p_course: "c", p_on: on },
    });
  const starCount = async () =>
    (await admin.from("stars").select("item_id").eq("user_id", b.id).eq("kind", "question")).data!.length;
  await Promise.all([star("q1", true), star("q1", true)]);
  check("starring twice saves one star", (await starCount()) === 1);
  await star("q1", false);
  check("a star comes off", (await starCount()) === 0);
  sql(`insert into public.stars (user_id, kind, item_id, unit_id, course_id)
    select '${b.id}', 'question', 'x' || n, 'c.u', 'c' from generate_series(1, 499) n`);
  check("star 501 is refused", (await star("q2", true)).data === false && (await starCount()) === 499);
  check("a star already there still saves at the limit", (await star("x1", true)).data === true);
  sql(`delete from public.stars where user_id = '${b.id}' and kind = 'question'`);

  // Last week is over, so its days can't move while this runs. Every day since then has some studying.
  const streak = async (missed: number[]) => {
    sql(`delete from public.daily_activity where user_id = '${hidden.id}'`);
    sql(`insert into public.daily_activity (user_id, day, activities)
      select '${hidden.id}', d::date, 1 from generate_series(date_trunc('week', public.pacific_today()) - interval '7 days',
        public.pacific_today() - 1, interval '1 day') d
      where d::date - (date_trunc('week', public.pacific_today()) - interval '7 days')::date <> all ('{${missed.join()}}'::int[])`);
    return (await admin.rpc("streak_state", { p_user: hidden.id })).data as {
      streak: number;
      day_off: boolean;
    };
  };
  const whole = await streak([]);
  const thisWeek = whole.streak - 7;
  check(
    "a streak counts each day, and today isn't missed yet",
    thisWeek >= 0 && thisWeek <= 6 && !whole.day_off,
  );
  check("one missed day a week doesn't end a streak", (await streak([2])).streak === 6 + thisWeek);
  check("a second missed day ends it", (await streak([2, 4])).streak === 2 + thisWeek);
  check("last week's day off isn't this week's", !(await streak([6])).day_off);
  sql(`delete from public.daily_activity where user_id = '${hidden.id}'`);
  const none = (await admin.rpc("streak_state", { p_user: hidden.id })).data as { streak: number };
  check("no studying is no streak", none.streak === 0);

  const weekly = { user_id: b.id, kind: "weekly", ref: "c:2026-12-14", expires_at: now };
  const firstTry = await admin.from("activity_sessions").insert(weekly).select("id").single();
  check("a student can start a weekly challenge", !firstTry.error);
  check(
    "a week's challenge can't be started twice",
    (await admin.from("activity_sessions").insert(weekly)).error?.code === "23505",
  );
  await admin.from("activity_sessions").delete().eq("id", firstTry.data!.id);
  const daily = { user_id: b.id, kind: "daily", ref: "2026-12-20", expires_at: now };
  const firstDaily = await admin.from("activity_sessions").insert(daily).select("id").single();
  check("a student can answer a question of the day", !firstDaily.error);
  check(
    "a day's question can't be started twice",
    (await admin.from("activity_sessions").insert(daily)).error?.code === "23505",
  );
  await admin.from("activity_sessions").delete().eq("id", firstDaily.data!.id);
  check("B can't remove own stars directly", !!(await stars.delete().eq("user_id", b.id)).error);
  for (const change of [
    { role: "admin" },
    { muted_until: null },
    { nickname: "Free Text" },
    { onboarded_at: now },
    { id: b.id },
  ]) {
    check(
      `A can't change own ${Object.keys(change)}`,
      !!(await a.client.from("profiles").update(change).eq("id", a.id)).error,
    );
  }
  check(
    "A can change own theme",
    !(await a.client.from("profiles").update({ theme: "dark" }).eq("id", a.id)).error,
  );
  check(
    "B can't read the answers stored on a game session",
    !!(await b.client.from("activity_sessions").select("choice_orders")).error,
  );
  check(
    "A can't read a group they aren't in",
    (await admin.rpc("get_group", { p_user: a.id, p_group: group.data.id })).data === null,
  );
  check(
    "B can't read the owner id of their own group",
    !!(await b.client.from("groups").select("owner_id")).error,
  );
  check(
    "B can read their own group's name",
    (await b.client.from("groups").select("name")).data?.length === 1,
  );

  check(
    "a student can't see which admin handled a report",
    !!(await a.client.from("reports").select("resolved_by")).error,
  );
  check("a student can read their own reports", !(await a.client.from("reports").select("status")).error);
  // Review counts study time without changing where Continue goes
  const beat = (place: string | null) =>
    admin.rpc("heartbeat", {
      p_user: a.id,
      p_course: "c",
      p_unit: "c.timed",
      p_place: place,
      p_active: true,
    });
  const lastTab = async () =>
    (await admin.from("profiles").select("last_place").eq("id", a.id).single()).data?.last_place?.tab;
  sql(`delete from public.study_time where user_id = '${a.id}'`);
  await beat("practice");
  sql(`update public.study_time set last_beat_at = now() - interval '30 seconds' where user_id = '${a.id}'`);
  check("a beat with no place is accepted", !(await beat(null)).error);
  const timed = await admin.from("study_time").select("seconds").eq("user_id", a.id).eq("unit_id", "c.timed");
  check("its time counts", timed.data?.[0]?.seconds === 60, timed);
  check("Continue still points at the last real page", (await lastTab()) === "practice");

  // Someone removed from a group can't use the old code to come back
  type Group = { code: string; members: { key: string; nickname: string; isMe: boolean }[] };
  const view = async (): Promise<Group> =>
    (await admin.rpc("get_group", { p_user: b.id, p_group: group.data.id })).data;
  const first = (await view()).code;
  const join = (code: string) => admin.rpc("join_group", { p_user: a.id, p_code: code });
  const remove = (by: string, key: string) =>
    admin.rpc("remove_group_member", { p_user: by, p_group: group.data.id, p_key: key });
  check("A can join with the code", (await join(first)).data?.id === group.data.id);
  const { key } = (await view()).members.find((m) => !m.isMe)!;
  check("a member can't remove anyone", (await remove(a.id, key)).data === false);
  check("a wrong key removes no one", (await remove(b.id, "0000000000000000")).data === false);
  check("the code stays the same until someone is removed", (await view()).code === first);
  check("the owner can remove A", (await remove(b.id, key)).data === true);
  check("the old code stops working", (await join(first)).data?.error === "not_found");
  check("the new code is a fresh 8 characters", /^[A-HJKMNP-Z2-9]{8}$/.test((await view()).code));
  // Asking for a class, and the limits on writing to the team. No student can see that another one asked.
  type Outcome = { error?: string };
  const call = async (name: string, args: object) => {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return (data as Outcome).error ?? "ok";
  };
  const word = crypto.randomUUID().slice(0, 8);
  const ask = (user: { id: string }, name: string, note = "") =>
    call("request_class", { p_user: user.id, p_name: name, p_key: name.toLowerCase(), p_note: note });
  const tell = (message: string, page: string | null = null) =>
    call("send_feedback", { p_user: a.id, p_message: message, p_page: page });
  const flagOn = (kind: string, message = "") =>
    call("send_report", { p_user: a.id, p_target: "c.limits", p_kind: kind, p_message: message });
  /** Runs the same thing many times at once, then says how many got through. */
  const atOnce = async (send: (i: number) => Promise<string>) =>
    (await Promise.all(Array.from({ length: 8 }, (_, i) => send(i)))).filter((r) => r === "ok").length;
  /** Stands in for waiting out the 20 seconds. */
  const wait = (table: string, user = a) =>
    sql(`update public.${table} set created_at = now() - interval '21 seconds' where user_id = '${user.id}'`);

  check("B can ask for a class", (await ask(b, `Latin ${word}`, "Bob's note")) === "ok");
  check("8 requests at once: one gets in", (await atOnce((i) => ask(a, `Greek ${i} ${word}`))) === 1);
  check("the next one has to wait", (await ask(a, `LATIN ${word}`)) === "too_fast");
  wait("class_request_votes");
  check("A asking for B's class adds a vote", (await ask(a, `LATIN ${word}`)) === "ok");
  check("one vote each", (await ask(a, `latin ${word}`)) === "duplicate");
  wait("class_request_votes");
  check("a third class is fine", (await ask(a, `Third ${word}`)) === "ok");
  wait("class_request_votes");
  check("8 more at once: 3 a day is the limit", (await atOnce((i) => ask(a, `More ${i} ${word}`))) === 0);
  check("and it says so", (await ask(a, `Fourth ${word}`)) === "daily_limit");
  wait("class_request_votes", b);
  check(
    "the database refuses an overlong name",
    !!(await admin.rpc("request_class", { p_user: b.id, p_name: "x".repeat(81), p_key: word, p_note: "" }))
      .error,
  );

  const wanted = await admin
    .from("class_requests")
    .select("id, class_request_votes(user_id)")
    .eq("name_key", `latin ${word}`);
  const latin = wanted.data?.[0]?.id as number;
  check("both students are on one request", wanted.data?.[0]?.class_request_votes.length === 2, wanted);
  const asked = await a.client.from("class_request_votes").select("*");
  check(
    "A sees only their own requests, in their own words",
    asked.data?.length === 3 &&
      asked.data.every((r) => r.user_id === a.id) &&
      !JSON.stringify(asked.data).includes("Bob"),
    asked,
  );
  check(
    "A sees what was decided about the classes they asked for, and no others",
    (await a.client.from("class_requests").select("id, status")).data?.length === 3,
  );
  check(
    "B sees only the one they asked for",
    JSON.stringify((await b.client.from("class_requests").select("id")).data) === `[{"id":${latin}}]`,
  );
  for (const column of ["name_key", "created_at"])
    check(
      `A can't read ${column}, which could show that someone asked before them`,
      !!(await a.client.from("class_requests").select(column)).error,
    );
  check(
    "A can't count another student's votes",
    (await a.client.from("class_request_votes").select("user_id").eq("request_id", latin)).data?.length === 1,
  );

  type Wanted = { id: number; name: string; votes: number; status: string; notes: { text: string }[] };
  const list = async () =>
    ((await admin.rpc("admin_class_requests", { p_admin: boss.id })).data as Wanted[]).filter((r) =>
      r.name.includes(word),
    );
  const top = await list();
  check(
    "admins see the most wanted class first, with its notes",
    top[0]?.id === latin && top[0].votes === 2 && top[0].notes[0]?.text === "Bob's note",
    top,
  );
  const decide = (by: string, status: string) =>
    admin.rpc("admin_class_request", { p_admin: by, p_request: latin, p_status: status });
  check("a student can't decide, even through the server", !!(await decide(a.id, "added")).error);
  check("an unknown status is refused", !!(await decide(boss.id, "maybe")).error);
  check("an admin can decline a class", !(await decide(boss.id, "declined")).data?.error);
  check("doing it twice changes nothing", (await decide(boss.id, "declined")).data?.error === "not_found");
  const decisions = await admin
    .from("moderation_log")
    .select("action, admin_id")
    .eq("target", `class:${latin}`);
  check(
    "the decision is logged once, with who made it",
    JSON.stringify(decisions.data) === JSON.stringify([{ action: "class_declined", admin_id: boss.id }]),
    decisions,
  );
  check("a declined class moves to the end", (await list()).at(-1)?.id === latin);

  const leaver = await makeUser("leaver");
  await ask(leaver, `Latin ${word}`, "Leaving soon");
  await ask(leaver, `Only mine ${word}`); // Too soon, so it isn't saved.
  sql(
    `update public.class_request_votes set created_at = now() - interval '1 minute' where user_id = '${leaver.id}'`,
  );
  check("a student can ask for a class no one else did", (await ask(leaver, `Only mine ${word}`)) === "ok");
  await removeUser(leaver);
  const remaining = JSON.stringify(
    (
      await admin
        .from("class_requests")
        .select("name_key, class_request_votes(name, note)")
        .like("name_key", `%${word}`)
    ).data,
  );
  check(
    "deleting an account deletes its requests, and a class only it asked for",
    !remaining.includes("Leaving soon") &&
      !remaining.includes("only mine") &&
      remaining.includes(`latin ${word}`),
    remaining,
  );

  check("8 messages at once: one gets in", (await atOnce((i) => tell(`Note ${i}`))) === 1);
  wait("feedback");
  check("a problem report keeps its page", (await tell("It broke", "/courses")) === "ok");
  check("the same message twice is refused", (await tell("it BROKE", "/courses")) === "duplicate");
  check("a different one has to wait", (await tell("Still broken", "/courses")) === "too_fast");
  for (const i of [3, 4, 5]) {
    wait("feedback");
    check(`message ${i} of the day`, (await tell(`Number ${i}`)) === "ok");
  }
  wait("feedback");
  check("8 more at once: 5 a day is the limit", (await atOnce((i) => tell(`Extra ${i}`))) === 0);
  check("the limit says so", (await tell("Number 6")) === "daily_limit");

  check("8 mistake reports at once: one gets in", (await atOnce((i) => flagOn("typo", `${i}`))) === 1);
  check("the next one has to wait", (await flagOn("wrong")) === "too_fast");
  wait("reports");
  check("then it goes through", (await flagOn("wrong")) === "ok");
  check("the same report twice is refused", (await flagOn("wrong")) === "duplicate");
  wait("reports");
  for (let i = 0; i < 18; i++) {
    await flagOn("typo", `more ${i}`);
    wait("reports");
  }
  check("20 a day is the limit", (await flagOn("typo", "one more")) === "daily_limit");
  const anyone = await makeUser("newcomer", { onboarded_at: null });
  check("an account that isn't set up can't ask", (await ask(anyone, `Early ${word}`)) === "not_onboarded");
  await removeUser(anyone);

  // Two admins press Hide at the same moment
  const contested = await admin
    .from("comments")
    .insert({ user_id: b.id, course_id: "c", unit_id: "c.admins", kind: "tip", body: "x" })
    .select("id")
    .single();
  const act = (p_action: string) =>
    admin.rpc("admin_comment", { p_admin: boss.id, p_comment: contested.data!.id, p_action, p_note: null });
  const both = await Promise.all([act("hide"), act("hide"), act("hide"), act("hide")]);
  const logged = await admin
    .from("moderation_log")
    .select("action")
    .eq("target", `comment:${contested.data!.id}`);
  check(
    "only one of several admins at once hides a comment",
    both.filter((r) => !r.data?.error).length === 1,
    both,
  );
  check("only that one is logged", logged.data?.length === 1, logged);
  check("a comment that isn't reported can't be dismissed", (await act("dismiss")).data?.error === "handled");
  check("a hidden comment can be shown again", !(await act("unhide")).data?.error);
  await admin.from("comments").delete().eq("id", contested.data!.id);

  // Default nicknames never show a full last name, whichever way round the school stores it
  for (const [given, expected] of [
    ["Rivera, Maya", "Maya R."],
    ["Maya Rivera", "Maya R."],
    ["Rivera, Maya E. '27", "Maya R."],
    ["", "Student"],
    ["Rivera", "Student"],
    ["Rivera,", "Student"],
  ]) {
    const email = `name-${crypto.randomUUID()}@bcp.org`;
    const made = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: given },
    });
    const row = await admin.from("profiles").select("nickname").eq("id", made.data.user!.id).single();
    check(`"${given}" becomes "${expected}"`, row.data?.nickname === expected, row.data);
    await admin.auth.admin.deleteUser(made.data.user!.id);
  }

  // Accounts come only from our server. Supabase refuses anyone who asks it directly.
  const direct = `direct-${crypto.randomUUID()}@bcp.org`;
  const password = "river-otter-piano-41";
  for (const [what, tried] of [
    ["sign up with a password", await anon().auth.signUp({ email: direct, password })],
    ["sign up with an email code", await anon().auth.signInWithOtp({ email: direct })],
    ["sign up without an email", await anon().auth.signInAnonymously()],
  ] as const)
    check(`a visitor can't ${what}`, !!tried.error, tried);
  check(
    "a refused sign-up leaves no account",
    sql(`select count(*) from auth.users where email = '${direct}'`) === "0",
  );

  // Temporary passwords
  const reset = (who: string, target: string) =>
    admin.rpc("admin_reset_password", { p_admin: who, p_user: target });
  const second = await makeUser("admin2", { role: "admin" });
  check("a student can't reset a password", !!(await reset(a.id, b.id)).error);
  check("an admin can't reset another admin's password", !!(await reset(boss.id, second.id)).error);
  check("an admin can't reset their own password", !!(await reset(boss.id, boss.id)).error);
  check(
    "a refused reset changes and logs nothing",
    sql(
      `select count(*) from public.profiles where must_change_password and id in ('${b.id}','${second.id}','${boss.id}')`,
    ) === "0" &&
      sql(
        `select count(*) from public.moderation_log where action='reset_password' and target='user:${second.id}'`,
      ) === "0",
  );
  for (const column of [{ must_change_password: false }, { sessions_from: null }])
    check(
      `a student can't change ${Object.keys(column)[0]}`,
      !!(await a.client.from("profiles").update(column).eq("id", a.id)).error,
    );
  const byEmail = async (query: string) =>
    (await admin.rpc("admin_students", { p_admin: boss.id, p_query: query })).data?.length;
  check("an admin finds an account by its whole email", (await byEmail(b.email.toUpperCase())) === 1);
  check(
    "but not by part of one",
    (await byEmail(b.email.slice(1))) === 0 && (await byEmail("@bcp.org")) === 0,
  );
  await removeUser(second);

  // A mute follows the student through delete and re-signup
  const muted = await makeUser("muted", { muted_until: "infinity" });
  await admin.rpc("prepare_account_deletion", { p_user: muted.id });
  await removeUser(muted);
  const again = await admin.auth.admin.createUser({ email: muted.email, email_confirm: true });
  const back = await admin.from("profiles").select("muted_until").eq("id", again.data.user!.id).single();
  check(
    "a carried mute keeps no note",
    sql("select count(*) from public.carried_mutes where note is not null") === "0",
  );
  check("deleting an account doesn't clear a mute", back.data?.muted_until === "infinity", back.data);
  await admin.auth.admin.deleteUser(again.data.user!.id);
  await admin.from("carried_mutes").delete().neq("email_hash", "");

  // Two years unused means deleted. Anything more recent means kept.
  const old = "now() - interval '2 years 2 days'";
  const age = (id: string) =>
    sql(`update auth.users set created_at=${old}, last_sign_in_at=${old} where id='${id}';
      update auth.sessions set created_at=${old}, updated_at=${old}, refreshed_at=null where user_id='${id}'`);
  const names = ["unused", "session", "studied", "signedin", "newacct", "wrote"] as const;
  const aged = Object.fromEntries(
    await Promise.all(names.map(async (n) => [n, await makeUser(n)])),
  ) as Record<(typeof names)[number], Awaited<ReturnType<typeof makeUser>>>;
  for (const n of names) age(aged[n].id);
  sql(`update auth.sessions set refreshed_at=now() at time zone 'utc' where user_id='${aged.session.id}'`);
  sql(`insert into public.daily_activity (user_id, day) values ('${aged.studied.id}', current_date - 700)`);
  sql(`update auth.users set last_sign_in_at=now() - interval '700 days' where id='${aged.signedin.id}'`);
  sql(`update auth.users set created_at=now() - interval '700 days' where id='${aged.newacct.id}'`);
  sql(
    `insert into public.comments (user_id, course_id, unit_id, kind, body, created_at) values ('${aged.wrote.id}', 'c', 'c.old', 'question', 'old', now() - interval '700 days')`,
  );
  // An account that refuses to be deleted mustn't stop the rest.
  const stuck = await makeUser("stuck");
  age(stuck.id);
  sql(`create function public.rls_refuse() returns trigger language plpgsql as 'begin raise exception ''no''; end';
    create trigger rls_refuse before delete on auth.users for each row when (old.id = '${stuck.id}') execute function public.rls_refuse()`);
  // One frozen view of the database, so other tests adding or removing accounts right now don't change the count.
  const [before, removed, after] = sql(
    `begin isolation level repeatable read; select count(*) from auth.users;
      select public.delete_inactive_accounts(); select count(*) from auth.users; commit`,
  )
    .split("\n")
    .filter((line) => /^\d+$/.test(line))
    .map(Number) as [number, number, number];
  const left = (id: string) => sql(`select count(*) from auth.users where id='${id}'`) === "1";
  check("one stuck account doesn't stop the others", left(stuck.id));
  sql("drop function public.rls_refuse() cascade");
  await removeUser(stuck);
  check("an account unused for two years is deleted", !left(aged.unused.id) && removed === 1, removed);
  check(
    "a live session, studying, a sign-in, or a newer account keeps it",
    names.slice(1).every((n) => left(aged[n].id)),
    names.filter((n) => left(aged[n].id)),
  );
  check("the clean-up deletes nothing else", removed === 1 && after === before - removed, {
    before,
    removed,
    after,
  });
  for (const n of names.slice(1)) await removeUser(aged[n]);
  sql("delete from public.comments where unit_id = 'c.old'");

  // The nightly clean-up
  sql(`insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address) values
    ('${UUID}', gen_random_uuid(), '{"action":"rls-old"}', now() - interval '8 days', ''),
    ('${UUID}', gen_random_uuid(), '{"action":"rls-new"}', now() - interval '6 days', '')`);
  sql(
    "insert into public.carried_mutes values ('rls-ended', now() - interval '1 minute', null), ('rls-going', now() + interval '1 day', null)",
  );
  sql("select public.clean_up()");
  const entries = (action: string) =>
    sql(`select count(*) from auth.audit_log_entries where payload->>'action'='${action}'`);
  check("sign-in log entries last 7 days", entries("rls-old") === "0" && entries("rls-new") === "1");
  check(
    "ended mutes are cleared and current ones stay",
    sql("select string_agg(email_hash, ',') from public.carried_mutes where email_hash like 'rls-%'") ===
      "rls-going",
  );
  sql(
    "delete from auth.audit_log_entries where payload->>'action'='rls-new'; delete from public.carried_mutes where email_hash like 'rls-%'",
  );
  for (const job of ["clean_up", "delete_inactive_accounts"])
    check(`the secret key can't run ${job}`, !!(await admin.rpc(job)).error);
  check(
    "both jobs are scheduled",
    sql(
      "select count(*) from cron.job where active and jobname in ('clean-up','delete-inactive-accounts')",
    ) === "2",
  );
  check(
    "no API role can touch the schedule",
    sql(
      "select bool_or(has_schema_privilege(r,'cron','usage')) from unnest(array['anon','authenticated','service_role']) r",
    ) === "f",
  );
  const records = await admin.rpc("export_sign_in_records", { p_user: a.id });
  check(
    "sign-in records hold only this student's",
    !records.error &&
      records.data.signed_in_devices.length > 0 &&
      !JSON.stringify(records.data).includes(b.id) &&
      !JSON.stringify(records.data).includes(b.email),
    records,
  );

  const own = await a.client.rpc("get_home_state");
  check("A can load own home state", !own.error && own.data.weekXp === 0, own.error);

  // Admin functions check the role even when called with the secret key
  const adminCalls: [string, object][] = [
    ["admin_mute", { p_user: b.id, p_days: 1, p_note: "t" }],
    ["admin_rename", { p_user: b.id, p_nickname: "Renamed" }],
    ["admin_reset_xp", { p_user: a.id, p_note: "t" }],
    ["admin_announce", { p_title: "Hello", p_body: "" }],
    ["admin_students", { p_query: "Ren" }],
  ];
  for (const [name, args] of adminCalls) {
    check(`${name} refuses a student`, !!(await admin.rpc(name, { p_admin: a.id, ...args })).error);
    check(`${name} works for an admin`, !(await admin.rpc(name, { p_admin: boss.id, ...args })).error);
  }

  // Deleting or editing a comment can't reset the limits or hide what was reported
  const poster = await makeUser("poster");
  const post = (body: string) =>
    admin.rpc("create_comment", {
      p_user: poster.id,
      p_course: "c",
      p_unit: "c.evidence",
      p_topic: "c.evidence.t",
      p_parent: null,
      p_kind: "mistake",
      p_body: body,
    });
  const on = (name: string, id: number, extra: object = {}) =>
    admin.rpc(name, { p_user: poster.id, p_comment: id, ...extra });
  const bodyOf = async (id: number) =>
    (await admin.from("comments").select("status, body").eq("id", id).single()).data;
  const clean = (await post("first")).data.id as number;
  check(
    "an edit updates the linked report",
    !(await on("edit_comment", clean, { p_body: "better" })).data.error,
  );
  const linked = await admin.from("reports").select("message").eq("comment_id", clean).single();
  check("the admin sees the edited text", linked.data?.message === "better", linked);
  await on("delete_comment", clean);
  const erased = await bodyOf(clean);
  check(
    "deleting an unreported comment erases its text",
    erased?.status === "deleted" && erased.body === "-",
  );
  const withdrawn = await admin.from("reports").select("id").eq("target_id", "c.evidence.t");
  check("deleting a mistake post takes back its report", withdrawn.data?.length === 0, withdrawn);
  check("deleting doesn't reset the 20-second wait", (await post("second")).data.error === "too_fast");
  sql(`update public.comments set created_at = now() - interval '1 minute' where id = ${clean}`);
  const bad = (await post("something mean")).data.id as number;
  const flag = { p_user: b.id, p_comment: bad, p_reason: "mean", p_note: "" };
  await admin.rpc("report_comment", flag);
  check(
    "a reported comment can't be edited",
    (await on("edit_comment", bad, { p_body: "nice" })).data.error === "too_late",
  );
  await on("delete_comment", bad);
  const kept = await bodyOf(bad);
  check(
    "a reported comment keeps its text for admins",
    kept?.status === "deleted" && kept.body === "something mean",
    kept,
  );
  const seen = await admin.rpc("get_comments", {
    ...{ p_user: b.id, p_unit: "c.evidence", p_sort: "new", p_kind: null, p_topic: null, p_offset: 0 },
  });
  check("students don't see either one", seen.data.length === 0, seen.data);
  await admin.rpc("admin_comment", { p_admin: boss.id, p_comment: bad, p_action: "dismiss", p_note: "" });
  const handled = await bodyOf(bad);
  check(
    "handling the report erases the text",
    handled?.status === "deleted" && handled.body === "-",
    handled,
  );
  await admin.from("reports").delete().eq("target_id", "c.evidence.t");
  await admin.from("comments").delete().eq("unit_id", "c.evidence");
  await removeUser(poster);

  // What other students can see
  const board = await admin.rpc("get_leaderboard", {
    p_user: a.id,
    p_period: "all",
    p_scope: "course",
    p_scope_id: "c",
  });
  const studiers = await admin.rpc("get_unit_studiers", { p_user: a.id, p_unit: "c.u", p_sort: "time" });
  const feed = await admin.rpc("get_comments", {
    p_user: a.id,
    p_unit: "c.u",
    p_sort: "new",
    p_kind: null,
    p_topic: null,
    p_offset: 0,
  });
  const text = JSON.stringify([board.data, studiers.data, feed.data]);
  check(
    "leaderboard, studiers and feed have rows",
    board.data.length === 1 && studiers.data.length === 1 && feed.data.length === 1,
    text,
  );
  check(
    "they contain no ids or emails",
    ![a, b, hidden].some((u) => text.includes(u.id) || text.includes(u.email)) && !text.includes("@"),
  );
  check("hidden students don't appear", !text.includes("hidden"));
} finally {
  await admin.rpc("admin_announce", { p_admin: boss.id, p_title: null, p_body: null });
  await admin.from("reports").delete().eq("target_id", "c.limits");
  await admin.from("feedback").delete().in("user_id", [a.id, b.id]);
  await admin.from("moderation_log").delete().eq("admin_id", boss.id);
  for (const user of [a, b, hidden, boss]) await removeUser(user);
  await admin.from("comments").delete().eq("unit_id", "c.u");
  await admin.from("announcements").delete().in("title", ["Off", "Hello"]);
}
console.log(`RLS: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
