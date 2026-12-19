import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { allow, clientIp } from "@/lib/rate-limit";
import { safeNext } from "@/lib/safe-next";
import { userClient } from "@/lib/supabase/server";

/** False only when Supabase says Microsoft is off. If it can't answer, the student gets to try. */
async function microsoftIsOn() {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env();
  try {
    const settings = await fetch(new URL("/auth/v1/settings", SUPABASE_URL), {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(2000),
      next: { revalidate: 60 },
    });
    if (!settings.ok) return true;
    return (await settings.json()).external?.azure !== false;
  } catch {
    return true;
  }
}

/** Starts Microsoft sign-in (Supabase calls the provider "azure"). The PKCE check value goes into an HttpOnly cookie. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;
  const fail = (error: string) => NextResponse.redirect(new URL(`/sign-in?error=${error}`, origin));
  if (!(await allow("signInIp", await clientIp()))) return fail("slow");
  if (!(await microsoftIsOn())) return fail("closed");

  const callback = new URL("/auth/callback", origin);
  callback.searchParams.set("next", safeNext(params.get("next")));
  const queryParams: Record<string, string> = { domain_hint: env().ALLOWED_EMAIL_DOMAIN };
  if (params.get("switch") === "1") queryParams.prompt = "select_account";
  const supabase = await userClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "azure",
    options: { scopes: "email", redirectTo: callback.toString(), queryParams, skipBrowserRedirect: true },
  });
  if (error || !data.url) return fail("microsoft");
  return NextResponse.redirect(data.url);
}
