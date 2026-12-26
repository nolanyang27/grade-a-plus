import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { rememberDevice } from "@/lib/known-device";
import { restorePreferences } from "@/lib/preferences";
import { safeNext } from "@/lib/safe-next";
import { userClient } from "@/lib/supabase/server";

// The other half of /move/start: trades the one-time key for a session at this address.

const go = (to: URL) => {
  const answer = NextResponse.redirect(to, 303);
  answer.headers.set("cache-control", "private, no-store");
  answer.headers.set("referrer-policy", "no-referrer");
  return answer;
};

export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  const key = request.nextUrl.searchParams.get("key") ?? "";
  const signIn = new URL("/sign-in", request.url);
  signIn.searchParams.set("next", next);
  try {
    // Someone signed in here already keeps their own account, so a key from someone else's account can't replace it.
    if (await getSession()) return go(new URL(next, request.url));
    if (/^[0-9a-f]{20,128}$/i.test(key)) {
      const { data, error } = await (await userClient()).auth.verifyOtp({ type: "email", token_hash: key });
      if (!error && data.user?.email) {
        await Promise.allSettled([restorePreferences(data.user.id), rememberDevice(data.user.email)]);
        return go(new URL(next, request.url));
      }
    }
  } catch (error) {
    console.error("Move in failed:", error instanceof Error ? error.message : "unknown");
  }
  return go(signIn);
}
