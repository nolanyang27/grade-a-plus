import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { restorePreferences } from "@/lib/preferences";
import { isAllowedEmail, safeNext } from "@/lib/safe-next";
import { userClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, origin));
  const code = searchParams.get("code");
  if (!code) {
    // The database refused to create the account: the email isn't @bcp.org.
    const wrongDomain = /@bcp\.org|hook|signup/i.test(searchParams.get("error_description") ?? "");
    return go(`/sign-in?error=${wrongDomain ? "domain" : "microsoft"}`);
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
