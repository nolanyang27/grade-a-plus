import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { movingTo } from "@/lib/move";
import { safeNext } from "@/lib/safe-next";
import { adminClient } from "@/lib/supabase/admin";

// Cookies belong to one address, so a student signed in at the old one would be signed out at the new one. The proxy
// sends them here instead. Supabase makes a one-time key, good for 10 minutes, that opens a new session there. Their
// session here stays as it is. Nothing is emailed.

const go = (to: URL) => {
  const answer = NextResponse.redirect(to, 303);
  answer.headers.set("cache-control", "private, no-store");
  answer.headers.set("referrer-policy", "no-referrer");
  return answer;
};

export async function GET(request: NextRequest) {
  const all = await headers();
  const site = movingTo(all.get("host"));
  if (!site) return go(new URL("/", request.url));
  const next = safeNext(all.get("x-address"));
  try {
    const user = await getSession();
    if (user) {
      const { data, error } = await adminClient().auth.admin.generateLink({
        type: "magiclink",
        email: user.email,
      });
      const key = data?.properties?.hashed_token;
      if (!error && key && data.user?.id === user.id) {
        const to = new URL("/move/finish", site);
        to.searchParams.set("key", key);
        to.searchParams.set("next", next);
        return go(to);
      }
    }
  } catch (error) {
    console.error("Move failed:", error instanceof Error ? error.message : "unknown");
  }
  // They sign in once at the new address.
  return go(new URL(next, site));
}
