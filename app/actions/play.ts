"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actor, BAD_INPUT, NOT_SAVED, type Failure } from "@/lib/action";
import { findUnit } from "@/lib/content";
import { pacificToday } from "@/lib/format";
import { GAME_IDS, type Result, type RoundView } from "@/lib/play/games";
import { deal, finish, limitMs, move, view, type Refusal, type Round } from "@/lib/play/round";
import { adminClient, rpc } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

/** `over` means no retry can save this round. */
type Refused = Failure & { over?: true };
const REFUSED: Record<Refusal["error"], Refused> = {
  bad: { error: BAD_INPUT },
  fast: { error: "That was too fast to count. Take a second and try again." },
  late: { error: "Time ran out before that reached us, so this round doesn't count.", over: true },
};

const Start = z.strictObject({ unit: z.string().max(120), game: z.enum(GAME_IDS) });

export async function startGame(
  input: z.input<typeof Start>,
): Promise<Failure | { session: string; round: RoundView }> {
  const user = await actor("game");
  if ("error" in user) return user;
  const parsed = Start.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const found = await findUnit(parsed.data.unit, user.isAdmin);
  const round = found && deal(found.unit, parsed.data.game);
  if (!found || !round) return { error: BAD_INPUT };
  const now = Date.now();
  const { data, error } = await adminClient()
    .from("activity_sessions")
    .insert({
      user_id: user.id,
      kind: "game",
      ref: round.game,
      course_id: found.course.id,
      unit_id: found.unit.id,
      choice_orders: { round, turn: 0 },
      started_at: new Date(now).toISOString(),
      expires_at: new Date(now + limitMs(round.game)).toISOString(),
    })
    .select("id")
    .single();
  return error ? { error: NOT_SAVED } : { session: data.id, round: view(round) };
}

/** The student's own unfinished or finished round. Someone else's looks the same as one that doesn't exist. */
async function ownRound(userId: string, session: string) {
  const { data } = await adminClient()
    .from("activity_sessions")
    .select("choice_orders, started_at, finished_at, course_id, unit_id, result")
    .eq("id", session)
    .eq("user_id", userId)
    .eq("kind", "game")
    .maybeSingle();
  if (!data) return null;
  const { round, turn } = data.choice_orders as { round: Round; turn: number };
  return { ...data, round, turn, ms: Date.now() - Date.parse(data.started_at) };
}

const Move = z.strictObject({ session: z.uuid(), a: z.int().min(0), b: z.int().min(0) });

/** One Match pair or one Speed recall answer. The server checks it, times it, and keeps it. */
export async function playMove(
  input: z.input<typeof Move>,
): Promise<Refused | { correct: boolean; answer?: number }> {
  const user = await actor("answer");
  if ("error" in user) return user;
  const parsed = Move.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { session, a, b } = parsed.data;
  const played = await ownRound(user.id, session);
  if (!played || played.finished_at) return { error: BAD_INPUT };
  const result = move(played.round, a, b, played.ms);
  if ("error" in result) return REFUSED[result.error];
  const { round, ...reply } = result;
  if (round !== played.round) {
    // Only saves if no other move got in since we read the round, so moves sent at once can't hide a miss.
    const { data, error } = await adminClient()
      .from("activity_sessions")
      .update({ choice_orders: { round, turn: played.turn + 1 } })
      .eq("id", session)
      .is("finished_at", null)
      .eq("choice_orders->>turn", String(played.turn))
      .select("id");
    if (error || !data.length) return { error: NOT_SAVED };
  }
  return reply;
}

/** The same cap `award_xp` enforces in the database. */
const DAILY_XP = 1500;
const Finish = z.strictObject({ session: z.uuid(), answer: z.array(z.int().min(-1).max(9)).max(10) });

/** When a daily cap held the XP back, finds out which one, so the page can say so. */
async function withLimit(userId: string, result: Result): Promise<Result> {
  if (result.xp >= result.worth) return result;
  const { data } = await adminClient()
    .from("daily_activity")
    .select("xp")
    .eq("user_id", userId)
    .eq("day", pacificToday())
    .maybeSingle();
  return { ...result, limit: (data?.xp ?? 0) >= DAILY_XP ? "day" : "game" };
}

/** Grades the stored round and pays once. A retry gets the same result back. */
export async function finishGame(input: z.input<typeof Finish>): Promise<Refused | { result: Result }> {
  const user = await actor("game");
  if ("error" in user) return user;
  const parsed = Finish.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { session, answer } = parsed.data;
  const played = await ownRound(user.id, session);
  if (!played) return { error: BAD_INPUT };
  if (played.finished_at) return { result: await withLimit(user.id, played.result as Result) };
  const graded = finish(played.round, answer, played.ms);
  if ("error" in graded) return REFUSED[graded.error];
  const saved = await rpc<{ error?: string; result: Result }>("finish_game", {
    p_user: user.id,
    p_session: session,
    p_score: graded.score,
    p_xp: graded.worth,
    p_result: graded,
  });
  if (saved.error) return saved.error === "expired" ? REFUSED.late : REFUSED.bad;
  revalidatePath("/", "layout");
  return { result: await withLimit(user.id, saved.result) };
}

/** Makes the flashcards for what was missed due now. Which cards those are comes from the saved result. */
export async function reviewMissed(session: string): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  if (!z.uuid().safeParse(session).success) return { error: BAD_INPUT };
  const played = await ownRound(user.id, session);
  if (!played?.finished_at) return { error: BAD_INPUT };
  const due = new Date().toISOString();
  const rows = (played.result as Result).cards.map((card_id) => ({
    user_id: user.id,
    card_id,
    unit_id: played.unit_id,
    course_id: played.course_id,
    due,
  }));
  // Leaves what the scheduler has learned about a card alone and only moves its due date.
  const { error } = await (await userClient()).from("card_state").upsert(rows);
  if (error) return { error: NOT_SAVED };
  revalidatePath("/", "layout");
  return { ok: true };
}
