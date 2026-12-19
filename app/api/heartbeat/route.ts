import type { NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { findUnit } from "@/lib/content";
import { allow } from "@/lib/rate-limit";
import { rpc } from "@/lib/supabase/admin";

const Beat = z.object({
  unit: z.string().max(120),
  tab: z.enum(["learn", "practice", "play", "community"]).nullable(),
  beat: z.boolean(),
});

/** The database decides how much time a beat is worth, so sending more of them gains nothing. */
export async function POST(request: NextRequest) {
  const done = new Response(null, { status: 204 });
  // sendBeacon isn't a Server Action, so check the origin here.
  if (
    request.headers.get("origin") !== request.nextUrl.origin &&
    request.headers.get("sec-fetch-site") !== "same-origin"
  )
    return new Response(null, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 500) return new Response(null, { status: 413 });
  const body = Beat.safeParse(await request.json().catch(() => null));
  const user = await getUser();
  // The proxy's answer too. A deleted student's token still passes there until it runs out.
  const signedOut = Response.json({ error: "signed_out" }, { status: 401 });
  if (!user) return signedOut;
  if (!body.success || !user.onboarded || !(await allow("any", user.id))) return done;
  const found = await findUnit(body.data.unit, user.isAdmin);
  if (!found) return done;
  try {
    await rpc("heartbeat", {
      p_user: user.id,
      p_course: found.course.id,
      p_unit: found.unit.id,
      p_place: body.data.tab,
      p_active: body.data.beat && body.data.tab !== "community",
    });
  } catch (error) {
    // The account was deleted after the check above, so there's no student to save time for.
    if (((error as Error).cause as { code?: string } | undefined)?.code === "23503") return signedOut;
    throw error;
  }
  return done;
}
