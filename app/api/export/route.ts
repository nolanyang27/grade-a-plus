import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { allow } from "@/lib/rate-limit";
import { adminClient, rpc } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

const OWN = [
  "enrollments",
  "topic_reviewed",
  "topic_mastery",
  "attempts",
  "mistakes",
  "card_state",
  "xp_events",
  "study_time",
  "daily_activity",
  "reports",
  "feedback",
];
const PAGE = 1000;

const failed = () =>
  NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });

/** Everything we hold about the signed-in student, as one JSON file. */
export async function GET() {
  const user = await getUser();
  if (!user || !(await allow("any", user.id)))
    return NextResponse.json({ error: "signed_out" }, { status: 401 });
  const supabase = await userClient();
  const data: Record<string, unknown> = {
    account: { email: user.email },
  };
  for (const table of OWN) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await supabase
        .from(table)
        .select("*")
        .range(from, from + PAGE - 1);
      if (error) return failed();
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    data[table] = rows;
  }
  const db = adminClient();
  // Read with the secret key because students can't read these tables directly. Every query is limited to this student.
  const mine: [string, string, string][] = [
    ["comments", "comments", "unit_id, topic_id, kind, body, status, created_at"],
    ["helpful_votes", "comment_votes", "comment_id, created_at"],
    ["comment_reports", "comment_reports", "comment_id, reason, note, status, created_at"],
    ["groups", "group_members", "joined_at, groups(name)"],
    // Not choice_orders: for games it holds the answers.
    [
      "quiz_and_game_sessions",
      "activity_sessions",
      "kind, ref, item_ids, started_at, finished_at, score, result",
    ],
  ];
  for (const [key, table, columns] of mine) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await db
        .from(table)
        .select(columns)
        .eq("user_id", user.id)
        .range(from, from + PAGE - 1);
      if (error) return failed();
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    data[key] = rows;
  }
  const { data: profile, error } = await db
    .from("profiles")
    .select(
      "nickname, visible, theme, reduce_motion, last_place, muted_until, mute_note, onboarded_at, created_at",
    )
    .eq("id", user.id)
    .single();
  if (error) return failed();
  data.profile = profile;
  data.sign_in_records = await rpc("export_sign_in_records", { p_user: user.id });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": 'attachment; filename="grade-a-plus-data.json"',
      "cache-control": "private, no-store",
    },
  });
}
