"use server";
import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { nicknameProblem, normalize } from "@/lib/community/text";
import { isRightCode, needsEmailCode, sendEmailCode } from "@/lib/email-code";
import { env, signUpMode } from "@/lib/env";
import {
  BAD_INPUT,
  NOT_SAVED,
  ONLY_SCHOOL,
  SIGNED_OUT,
  SIGN_UP_CLOSED,
  SLOW_DOWN,
  TOO_MANY_ACCOUNTS,
  TOO_MANY_TRIES,
} from "@/lib/messages";
import { isKnownDevice, rememberDevice } from "@/lib/known-device";
import { cleanPassword, MAX_BYTES, passwordProblem } from "@/lib/password";
import { restorePreferences } from "@/lib/preferences";
import { allow, allowEmail, clientIp } from "@/lib/rate-limit";
import { isAllowedEmail, safeNext } from "@/lib/safe-next";
import { adminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";

// Passwords are never logged, returned, or put in an address or an error. Supabase keeps only a bcrypt hash.
// Unless the email code is on, the site can't tell whether an address belongs to the person typing it.

/** Goes back to the form. The email and the username are there for browsers without JavaScript, where the page loads again. */
export type SignInState = {
  email: string;
  nickname?: string;
  error?: string;
  field?: "email" | "nickname" | "password" | "code" | "emailCode";
  /** A sign-up code went to the email, so the form asks for it. */
  sent?: boolean;
};

const WRONG = "That email or password isn't right.";
const READY = "Your account is ready, but we couldn't sign you in. Try signing in.";
const NOT_CREATED = "We couldn't create your account. Try again in a minute.";
const UNAVAILABLE = "Sign-in isn't working right now. Try again in a few minutes.";
/** Supabase answers at once when there's no such account, and takes about 0.1 s to check a password when there is. */
const SAME_WAIT = 600;

const readEmail = (form: FormData) =>
  String(form.get("email") ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 254);
const isSchoolEmail = (email: string) =>
  isAllowedEmail(email, env().ALLOWED_EMAIL_DOMAIN) && z.email().safeParse(email).success;

/** Puts the session in this browser's cookies. Says "wrong" only when Supabase did. */
async function openSession(email: string, password: string): Promise<{ id: string } | { wrong: boolean }> {
  // No account has one this long, and bcrypt would ignore the end of it.
  if (Buffer.byteLength(password) > MAX_BYTES) return { wrong: true };
  const { data, error } = await (await userClient()).auth.signInWithPassword({ email, password });
  if (data.user) return { id: data.user.id };
  return { wrong: error?.status === 400 };
}

/** Runs the part of an action that can break. Anything it throws becomes a message, so nobody loses what they typed. */
async function orElse<T>(work: () => Promise<T>, failed: T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error("Account action failed:", error instanceof Error ? error.message : "unknown");
    return failed;
  }
}

/** Nice to have. A student who has the right password gets in even when these fail. */
const settleIn = (id: string, email: string) =>
  Promise.allSettled([restorePreferences(id), rememberDevice(email)]);

/** The forms always send a form. Anyone can call an action with something else, and that gets this answer. */
const NOT_A_FORM: SignInState = { email: "", error: BAD_INPUT };

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  if (!(form instanceof FormData)) return NOT_A_FORM;
  const email = readEmail(form);
  const problem = await orElse(() => trySignIn(email, form), { email, error: UNAVAILABLE });
  if (problem) return problem;
  redirect(safeNext(form.get("next")));
}

/** Returns what went wrong, or null once the student is signed in. A limit that can't be checked throws, so it refuses. */
async function trySignIn(email: string, form: FormData): Promise<SignInState | null> {
  const started = Date.now();
  const password = cleanPassword(form.get("password"));
  if (!isSchoolEmail(email)) return { email, error: ONLY_SCHOOL, field: "email" };
  if (!password) return { email, error: "Type your password.", field: "password" };
  const room = (await isKnownDevice(email))
    ? await allow("signInKnown", email)
    : await allowEmail(email, await clientIp());
  if (!room) return { email, error: TOO_MANY_TRIES };

  const session = await openSession(email, password);
  if (!("id" in session)) {
    await new Promise((done) => setTimeout(done, SAME_WAIT - (Date.now() - started)));
    return session.wrong ? { email, error: WRONG, field: "password" } : { email, error: UNAVAILABLE };
  }
  await settleIn(session.id, email);
  return null;
}

/** Compares hashes, so the time it takes says nothing about how much of the code was right, or how long it is. */
const isJoinCode = (typed: unknown) => {
  const hash = (text: unknown) =>
    createHash("sha256")
      .update(
        String(text ?? "")
          .trim()
          .toLowerCase(),
      )
      .digest();
  return timingSafeEqual(hash(typed), hash(env().JOIN_CODE));
};

/** The only way to make an account. Supabase refuses sign-ups that don't come from here. */
export async function createAccount(_: SignInState, form: FormData): Promise<SignInState> {
  if (!(form instanceof FormData)) return NOT_A_FORM;
  const typed = { email: readEmail(form), nickname: String(form.get("nickname") ?? "").slice(0, 100) };
  const problem = await orElse(() => tryCreate(typed, form), { ...typed, error: NOT_CREATED });
  if (problem) return problem;
  redirect(safeNext(form.get("next")));
}

async function tryCreate(
  typed: { email: string; nickname: string },
  form: FormData,
): Promise<SignInState | null> {
  const mode = signUpMode();
  const { email, nickname } = typed;
  const password = cleanPassword(form.get("password"));
  if (mode === "closed") return { ...typed, error: SIGN_UP_CLOSED };
  if (!isSchoolEmail(email)) return { ...typed, error: ONLY_SCHOOL, field: "email" };
  const badNickname = nicknameProblem(nickname);
  if (badNickname) return { ...typed, error: badNickname, field: "nickname" };
  const problem = passwordProblem(password, email);
  if (problem) return { ...typed, error: problem, field: "password" };

  const ip = await clientIp();
  if (mode === "code") {
    if (!(await allow("joinIp", ip))) return { ...typed, error: TOO_MANY_TRIES };
    if (!isJoinCode(form.get("code")))
      return { ...typed, error: "That join code isn't right.", field: "code" };
  }
  if (needsEmailCode(email)) {
    const code = String(form.get("emailCode") ?? "").trim();
    if (form.get("resend") || !code) return sendCode(typed, ip);
    if (!(await allow("codeTry", email)) || !(await allow("codeTryDay", email)))
      return { ...typed, sent: true, error: TOO_MANY_TRIES };
    if (!isRightCode(email, code, env().SUPABASE_SECRET_KEY))
      return { ...typed, sent: true, error: WRONG_CODE, field: "emailCode" };
  }
  if (!(await allow("createIp", ip))) return { ...typed, error: TOO_MANY_ACCOUNTS };

  // With the email code off, confirmed only so Supabase lets them sign in, and nobody checked the address.
  const { data, error } = await adminClient().auth.admin.createUser({ email, password, email_confirm: true });
  if (error?.code === "email_exists")
    return {
      ...typed,
      error:
        "That email already has an account. Sign in instead. If you didn't make it, tell a Bellcurve admin.",
      field: "email",
    };
  if (error) return { ...typed, error: NOT_CREATED };
  // From here on the account exists, so a failure can't say that it wasn't created.
  const { id } = data.user!;
  return orElse(() => enterNewAccount(id, typed, password), { ...typed, error: READY });
}

const WRONG_CODE = "That code isn't right. Use the one in the newest email from Bellcurve.";

/** Emails the sign-up code. The form then asks for it, and sends everything again with it. */
async function sendCode(typed: { email: string; nickname: string }, ip: string): Promise<SignInState> {
  if (!(await allow("codeSendIp", ip)) || !(await allow("codeSend", typed.email)))
    return {
      ...typed,
      sent: true,
      error: "We've sent a lot of codes to that email. Wait an hour and try again.",
    };
  if (!(await sendEmailCode(typed.email)))
    return { ...typed, error: "We couldn't send the email. Try again in a minute." };
  return { ...typed, sent: true, field: "emailCode" };
}

async function enterNewAccount(id: string, typed: { email: string; nickname: string }, password: string) {
  // The username is all the setup there is. If it can't be saved, /onboarding asks for it when they get in.
  const saved = adminClient()
    .from("profiles")
    .update({ nickname: normalize(typed.nickname), onboarded_at: new Date().toISOString() })
    .eq("id", id);
  await Promise.allSettled([saved]);
  const session = await openSession(typed.email, password);
  if (!("id" in session)) return { ...typed, error: READY };
  await settleIn(id, typed.email);
  return null;
}

export type PasswordState = { done?: number; error?: string; field?: "current" | "password" };

/**
 * For Settings, and for a student who was given a temporary password. Asks for the current password, so someone at a
 * computer that was left signed in can't take the account. Then every other device is signed out.
 */
export async function changePassword(_: PasswordState, form: FormData): Promise<PasswordState> {
  const problem = await orElse(() => tryChange(form), { error: NOT_SAVED });
  if (problem) return problem;
  revalidatePath("/", "layout");
  if (form.has("next")) redirect(safeNext(form.get("next")));
  return { done: Date.now() };
}

async function tryChange(form: FormData): Promise<PasswordState | null> {
  const user = await getSession();
  if (!user) return { error: SIGNED_OUT };
  if (!(await allow("any", user.id))) return { error: SLOW_DOWN };
  const current = cleanPassword(form.get("current"));
  const password = cleanPassword(form.get("password"));
  const problem =
    passwordProblem(password, user.email) ??
    (password === current ? "Pick a password you haven't used here." : null);
  if (problem) return { error: problem, field: "password" };
  if (!(await allow("changePassword", user.id))) return { error: TOO_MANY_TRIES };

  const session = await openSession(user.email, current);
  if (!("id" in session))
    return session.wrong
      ? { error: "That isn't your current password.", field: "current" }
      : { error: NOT_SAVED };
  const supabase = await userClient();
  const { data } = await supabase.auth.getClaims();
  const profile = adminClient().from("profiles");
  const signedOut = await profile
    .update({ sessions_from: new Date(data!.claims.iat * 1000).toISOString() })
    .eq("id", user.id);
  if (signedOut.error) return { error: NOT_SAVED };
  // Supabase ends every session except the one that was just opened.
  const changed = await supabase.auth.updateUser({ password });
  if (changed.error) return { error: NOT_SAVED };
  if (user.mustChangePassword) {
    const { error } = await profile.update({ must_change_password: false }).eq("id", user.id);
    if (error) return { error: NOT_SAVED };
  }
  await Promise.allSettled([rememberDevice(user.email)]);
  return null;
}
