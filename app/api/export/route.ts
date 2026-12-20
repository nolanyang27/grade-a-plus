import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { SLOW_DOWN } from "@/lib/messages";
import { allow } from "@/lib/rate-limit";
import { adminClient, rpc } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

// Each table with the columns that put its rows in a fixed order, so paging can't skip or repeat one.
const OWN: Record<string, string[]> = {
  enrollments: ["course_id"],
  topic_reviewed: ["topic_id"],
  topic_mastery: ["topic_id"],
  attempts: ["id"],
  mistakes: ["question_id"],
  card_state: ["card_id"],
  stars: ["kind", "item_id"],
  xp_events: ["id"],
  study_time: ["day", "unit_id"],
  daily_activity: ["day"],
  feedback: ["id"],
};
const PAGE = 1000;

const failed = () =>
  NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });

const tooMany = (error: string) => NextResponse.json({ error }, { status: 429 });

/** Everything we hold about the signed-in student, as one JSON file. */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "signed_out" }, { status: 401 });
  if (!(await allow("any", user.id))) return tooMany(SLOW_DOWN);
  if (!(await allow("export", user.id))) return tooMany("Too many downloads. Try again in an hour.");
  const supabase = await userClient();
  const db = adminClient();
  const data: Record<string, unknown> = { account: { email: user.email } };
  const add = async (key: string, from: typeof db, table: string, columns: string, order: string[]) => {
    const rows: unknown[] = [];
    for (;;) {
      let query = from.from(table).select(columns).eq("user_id", user.id);
      for (const column of order) query = query.order(column);
      const { data: page, error } = await query.range(rows.length, rows.length + PAGE - 1);
      if (error) throw new Error(`export ${table}: ${error.code}`);
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    data[key] = rows;
  };
  try {
    for (const [table, order] of Object.entries(OWN)) await add(table, supabase, table, "*", order);
    // Read with the secret key because students can't read these tables directly, or because a column is left out:
    // the admin who resolved a report, and choice_orders, which holds the answers to a game.
    await add(
      "reports",
      db,
      "reports",
      "target_id, kind, message, comment_id, status, created_at, resolved_at, resolution_note",
      ["id"],
    );
    await add("comments", db, "comments", "unit_id, topic_id, kind, body, status, created_at", ["id"]);
    await add("helpful_votes", db, "comment_votes", "comment_id, created_at", ["comment_id"]);
    await add("comment_reports", db, "comment_reports", "comment_id, reason, note, status, created_at", [
      "comment_id",
    ]);
    await add(
      "class_requests",
      supabase,
      "class_request_votes",
      "name, note, created_at, class_requests(status)",
      ["request_id"],
    );
    await add("groups", db, "group_members", "joined_at, groups(name)", ["group_id"]);
    await add(
      "quiz_and_game_sessions",
      db,
      "activity_sessions",
      "kind, ref, item_ids, started_at, finished_at, score, result",
      ["id"],
    );
  } catch (error) {
    console.error((error as Error).message);
    return failed();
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
