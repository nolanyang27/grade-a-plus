import "server-only";
import { cookies } from "next/headers";
import { cookieOptions } from "@/lib/supabase/cookies";
import { userClient } from "@/lib/supabase/server";

/** The server reads these before it draws a page, so a chosen theme never flashes. */
export async function setPreferenceCookies(theme: string, reduceMotion: boolean | null) {
  const jar = await cookies();
  if (theme === "system") jar.delete("theme");
  else jar.set("theme", theme, cookieOptions);
  if (reduceMotion === null) jar.delete("motion");
  else jar.set("motion", reduceMotion ? "reduce" : "full", cookieOptions);
}

/** After sign-in: brings this student's saved choices to this device. If they can't be read, no one else's stay. */
export async function restorePreferences(userId: string) {
  const { data } = await (
    await userClient()
  )
    .from("profiles")
    .select("theme, reduce_motion")
    .eq("id", userId)
    .maybeSingle();
  await setPreferenceCookies(data?.theme ?? "system", data?.reduce_motion ?? null);
}
