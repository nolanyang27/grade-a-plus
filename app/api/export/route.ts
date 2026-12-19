import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { allow } from "@/lib/rate-limit";
import { adminClient } from "@/lib/supabase/admin";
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

/** Everything we hold about the signed-in student, as one JSON file. */
export async function GET() {
  const user = await getUser();
  if (!user || !(await allow("any", user.id)))
    return NextResponse.json({ error: "signed_out" }, { status: 401 });
  const supabase = await userClient();
  const data: Record<string, unknown> = {
    account: { email: user.email, nickname: user.nickname, visible: user.visible },
  };
  for (const table of OWN) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await supabase
        .from(table)
        .select("*")
        .range(from, from + PAGE - 1);
      if (error)
        return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    data[table] = rows;
  }
  const db = adminClient();
  const [comments, votes, groups] = await Promise.all([
    db.from("comments").select("unit_id, topic_id, kind, body, status, created_at").eq("user_id", user.id),
    db.from("comment_votes").select("comment_id, created_at").eq("user_id", user.id),
    db.from("group_members").select("joined_at, groups(name)").eq("user_id", user.id),
  ]);
  Object.assign(data, { comments: comments.data, helpful_votes: votes.data, groups: groups.data });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": 'attachment; filename="grade-a-plus-data.json"',
      "cache-control": "private, no-store",
    },
  });
}
