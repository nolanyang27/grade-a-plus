"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actor, BAD_INPUT, NOT_SAVED, SIGNED_OUT, SLOW_DOWN, type Failure } from "@/lib/action";
import { getUser } from "@/lib/auth";
import { size } from "@/lib/community/harm";
import { tooLong } from "@/lib/community/limits";
import { nicknameProblem, normalize } from "@/lib/community/text";
import { getCourse } from "@/lib/content";
import { pacificToday } from "@/lib/format";
import { PAST_DATE, TOO_MANY_TRIES } from "@/lib/messages";
import { cleanPassword, MAX_BYTES } from "@/lib/password";
import { setPreferenceCookies } from "@/lib/preferences";
import { forgetDevice } from "@/lib/known-device";
import { allow } from "@/lib/rate-limit";
import { isPage, MAX_MESSAGE, whyNotSent } from "@/lib/requests";
import { adminClient, rpc } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

/** If the session had already ended, no cookie changes, so without the refresh the signed-in header would stay. */
export async function signOut() {
  await (await userClient()).auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect("/");
}

export async function signOutEverywhere() {
  await (await userClient()).auth.signOut({ scope: "global" });
  revalidatePath("/", "layout");
  redirect("/");
}

const Onboarding = z.object({
  nickname: z.string().max(100),
  visible: z.boolean(),
  courses: z.array(z.object({ id: z.string().max(60), testDate: z.iso.date().nullable() })).max(20),
});

/** Lets setup stop at the nickname instead of sending a student back to it at the end. */
export async function checkNickname(nickname: string): Promise<Failure | void> {
  const user = await getUser();
  if (!user) return { error: SIGNED_OUT };
  if (!(await allow("any", user.id))) return { error: SLOW_DOWN };
  const parsed = z.string().max(100).safeParse(nickname);
  if (!parsed.success) return { error: BAD_INPUT };
  const problem = nicknameProblem(parsed.data);
  if (problem) return { error: problem };
}

export async function finishOnboarding(input: z.input<typeof Onboarding>): Promise<Failure | void> {
  const user = await getUser();
  if (!user) return { error: SIGNED_OUT };
  if (!(await allow("any", user.id))) return { error: SLOW_DOWN };
  const parsed = Onboarding.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const problem = nicknameProblem(parsed.data.nickname);
  if (problem) return { error: problem };
  for (const c of parsed.data.courses) {
    if (!(await getCourse(c.id))) return { error: BAD_INPUT };
    if (c.testDate && c.testDate < pacificToday()) return { error: PAST_DATE };
  }
  const supabase = await userClient();
  if (parsed.data.courses.length) {
    const rows = parsed.data.courses.map((c) => ({
      user_id: user.id,
      course_id: c.id,
      test_date: c.testDate,
    }));
    const { error } = await supabase.from("enrollments").upsert(rows);
    if (error) return { error: NOT_SAVED };
  }
  const { error } = await adminClient()
    .from("profiles")
    .update({
      nickname: normalize(parsed.data.nickname),
      visible: parsed.data.visible,
      onboarded_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) return { error: NOT_SAVED };
  revalidatePath("/", "layout");
}

export async function saveProfile(input: {
  nickname: string;
  visible: boolean;
}): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z.object({ nickname: z.string().max(100), visible: z.boolean() }).safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const problem = nicknameProblem(parsed.data.nickname);
  if (problem) return { error: problem };
  const { error } = await adminClient()
    .from("profiles")
    .update({ nickname: normalize(parsed.data.nickname), visible: parsed.data.visible })
    .eq("id", user.id);
  if (error) return { error: NOT_SAVED };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveAppearance(input: {
  theme: string;
  reduceMotion: boolean | null;
}): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z
    .object({ theme: z.enum(["system", "light", "dark"]), reduceMotion: z.boolean().nullable() })
    .safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { theme, reduceMotion } = parsed.data;
  const { error } = await (
    await userClient()
  )
    .from("profiles")
    .update({ theme, reduce_motion: reduceMotion })
    .eq("id", user.id);
  if (error) return { error: NOT_SAVED };
  await setPreferenceCookies(theme, reduceMotion);
  return { ok: true };
}

export async function setCourse(input: {
  course: string;
  on: boolean;
  testDate?: string | null;
}): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z
    .object({ course: z.string().max(60), on: z.boolean(), testDate: z.iso.date().nullish() })
    .safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const { course, on, testDate } = parsed.data;
  if (on && !(await getCourse(course, user.isAdmin))) return { error: BAD_INPUT };
  if (testDate && testDate < pacificToday()) return { error: PAST_DATE };
  const table = (await userClient()).from("enrollments");
  const { error } = on
    ? await table.upsert({
        user_id: user.id,
        course_id: course,
        ...(testDate !== undefined && { test_date: testDate }),
      })
    : await table.delete().eq("user_id", user.id).eq("course_id", course);
  if (error) return { error: NOT_SAVED };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * The box in Settings, and "Report a problem" when it comes with a page. Only admins read it, so it isn't filtered, and
 * a student who sounds in danger sees the support panel after it's sent.
 */
export async function sendFeedback(
  message: string,
  page: string | null = null,
): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z
    .object({ message: z.string().max(4000), page: z.string().refine(isPage).nullable() })
    .safeParse({ message, page });
  if (!parsed.success) return { error: BAD_INPUT };
  const text = normalize(parsed.data.message);
  if (!text) return { error: "Write something first." };
  if (size(text) > MAX_MESSAGE) return { error: tooLong(MAX_MESSAGE) };
  const { error } = await rpc<{ error?: string }>("send_feedback", {
    p_user: user.id,
    p_message: text,
    p_page: parsed.data.page,
  });
  return error ? { error: whyNotSent(error, "You already sent that.") } : { ok: true };
}

export async function dismissAnnouncement(id: number): Promise<void> {
  const user = await actor();
  if ("error" in user || !Number.isSafeInteger(id)) return;
  await adminClient().from("profiles").update({ dismissed_announcement: id }).eq("id", user.id);
  revalidatePath("/");
}

/**
 * Deletes every row, then the sign-in account. Comments stay, shown as "Deleted user". Asks for the password, like
 * changing it does, and shares its limit so the two can't be used for extra guesses.
 */
export async function deleteAccount(
  confirmation: string,
  typed: string,
): Promise<(Failure & { field?: "password" }) | void> {
  const user = await actor();
  if ("error" in user) return user;
  if (confirmation !== "DELETE") return { error: "Type DELETE to confirm." };
  if (!(await allow("changePassword", user.id))) return { error: TOO_MANY_TRIES, field: "password" };
  const wrong = { error: "That isn't your password.", field: "password" } as const;
  const password = cleanPassword(typed);
  if (!password || Buffer.byteLength(password) > MAX_BYTES) return wrong;
  const check = await (await userClient()).auth.signInWithPassword({ email: user.email, password });
  if (check.error) return check.error.status === 400 ? wrong : { error: NOT_SAVED };
  await rpc("prepare_account_deletion", { p_user: user.id });
  const { error } = await adminClient().auth.admin.deleteUser(user.id);
  if (error)
    return {
      error:
        "Your groups, feedback, and reports are deleted, but your account is still here. Try again in a minute to finish.",
    };
  await forgetDevice();
  await (await userClient()).auth.signOut({ scope: "local" });
  redirect("/");
}
