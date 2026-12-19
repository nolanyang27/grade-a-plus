import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { allow, clientIp } from "@/lib/rate-limit";
import { safeNext } from "@/lib/safe-next";
import { userClient } from "@/lib/supabase/server";

/** Starts Google sign-in. The PKCE check value goes into an HttpOnly cookie. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;
  const fail = (error: string) => NextResponse.redirect(new URL(`/sign-in?error=${error}`, origin));
  if (!(await allow("signInIp", await clientIp()))) return fail("slow");

  const callback = new URL("/auth/callback", origin);
  callback.searchParams.set("next", safeNext(params.get("next")));
  const queryParams: Record<string, string> = { hd: env().ALLOWED_EMAIL_DOMAIN };
  if (params.get("switch") === "1") queryParams.prompt = "select_account";
  const supabase = await userClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString(), queryParams, skipBrowserRedirect: true },
  });
  if (error || !data.url) return fail("google");
  return NextResponse.redirect(data.url);
}
