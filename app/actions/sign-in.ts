"use server";
import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { env, signUpMode } from "@/lib/env";
import {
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
// The site sends no email, so it can't tell whether an address belongs to the person typing it.

/** Goes back to the form. The email is there for browsers without JavaScript, where the page loads again. */
export type SignInState = { email: string; error?: string; field?: "email" | "password" | "code" };

const WRONG = "That email or password isn't right.";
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

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const started = Date.now();
  const email = readEmail(form);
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
  await Promise.all([restorePreferences(session.id), rememberDevice(email)]);
  redirect(safeNext(form.get("next")));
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
  const mode = signUpMode();
  const email = readEmail(form);
  const password = cleanPassword(form.get("password"));
  if (mode === "closed") return { email, error: SIGN_UP_CLOSED };
  if (!isSchoolEmail(email)) return { email, error: ONLY_SCHOOL, field: "email" };
  const problem = passwordProblem(password, email);
  if (problem) return { email, error: problem, field: "password" };

  const ip = await clientIp();
  if (mode === "code") {
    if (!(await allow("joinIp", ip))) return { email, error: TOO_MANY_TRIES };
    if (!isJoinCode(form.get("code"))) return { email, error: "That join code isn't right.", field: "code" };
  }
  if (!(await allow("createIp", ip))) return { email, error: TOO_MANY_ACCOUNTS };

  // Confirmed only so Supabase lets them sign in. Nobody checked the address.
  const { error } = await adminClient().auth.admin.createUser({ email, password, email_confirm: true });
  if (error?.code === "email_exists")
    return {
      email,
      error:
        "That email already has an account. Sign in instead. If you didn't make it, tell a Grade A+ admin.",
      field: "email",
    };
  if (error) return { email, error: "We couldn't create your account. Try again in a minute." };
  const session = await openSession(email, password);
  if (!("id" in session))
    return { email, error: "Your account is ready, but we couldn't sign you in. Try signing in." };
  await Promise.all([restorePreferences(session.id), rememberDevice(email)]);
  redirect(safeNext(form.get("next")));
}

export type PasswordState = { done?: number; error?: string; field?: "current" | "password" };

/**
 * For Settings, and for a student who was given a temporary password. Asks for the current password, so someone at a
 * computer that was left signed in can't take the account. Then every other device is signed out.
 */
export async function changePassword(_: PasswordState, form: FormData): Promise<PasswordState> {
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
  await rememberDevice(user.email);
  revalidatePath("/", "layout");
  if (form.has("next")) redirect(safeNext(form.get("next")));
  return { done: Date.now() };
}
