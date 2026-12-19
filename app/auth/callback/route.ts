import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { restorePreferences } from "@/lib/preferences";
import { isAllowedEmail, safeNext } from "@/lib/safe-next";
import { userClient } from "@/lib/supabase/server";

/** Supabase passes on the database's refusal or Microsoft's error. Anything not listed here gets the general message. */
const WHY: [RegExp, string][] = [
  [/only for @bcp\.org accounts/i, "domain"],
  // "Need admin approval": an administrator hasn't allowed the app yet.
  [/AADSTS(65001|90008|90094|90095)\b/, "approval"],
  // Microsoft sends this both when someone presses Cancel and when they leave its "Need admin approval" page.
  [/AADSTS65004\b/, "declined"],
];

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, origin));
  const code = searchParams.get("code");
  if (!code) {
    const description = searchParams.get("error_description") ?? "";
    return go(`/sign-in?error=${WHY.find(([text]) => text.test(description))?.[1] ?? "microsoft"}`);
  }
  const supabase = await userClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return go("/sign-in?error=microsoft");
  const { user } = data;
  if (!isAllowedEmail(user.email, env().ALLOWED_EMAIL_DOMAIN) || !user.email_confirmed_at) {
    await supabase.auth.signOut();
    return go("/sign-in?error=domain");
  }
  await restorePreferences(user.id);
  return go(safeNext(searchParams.get("next")));
}
