import "server-only";
import { cookies } from "next/headers";
import { userClient } from "@/lib/supabase/server";

const PREF = { path: "/", maxAge: 400 * 86400, sameSite: "lax", httpOnly: true } as const;

/** The server reads these before it draws a page, so a chosen theme never flashes. */
export async function setPreferenceCookies(theme: string, reduceMotion: boolean | null) {
  const jar = await cookies();
  if (theme === "system") jar.delete("theme");
  else jar.set("theme", theme, PREF);
  if (reduceMotion === null) jar.delete("motion");
  else jar.set("motion", reduceMotion ? "reduce" : "full", PREF);
}

/** After sign-in: brings this student's saved choices to this device, in place of anyone else's. */
export async function restorePreferences(userId: string) {
  const { data } = await (
    await userClient()
  )
    .from("profiles")
    .select("theme, reduce_motion")
    .eq("id", userId)
    .maybeSingle();
  if (data) await setPreferenceCookies(data.theme, data.reduce_motion);
}
