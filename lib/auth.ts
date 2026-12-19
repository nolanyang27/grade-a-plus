import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/lib/env";
import { isAllowedEmail } from "@/lib/safe-next";
import { userClient } from "@/lib/supabase/server";

export type User = {
  id: string;
  email: string;
  nickname: string;
  isAdmin: boolean;
  visible: boolean;
  theme: "system" | "light" | "dark";
  reduceMotion: boolean | null;
  onboarded: boolean;
  mutedUntil: string | null;
  lastPlace: { course: string; unit: string; tab: string } | null;
};

/** Checks the token's signature, then loads the profile. A deleted account has no profile and counts as signed out. */
export const getUser = cache(async (): Promise<User | null> => {
  const supabase = await userClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims || !isAllowedEmail(claims.email, env().ALLOWED_EMAIL_DOMAIN)) return null;
  const { data: p, error } = await supabase
    .from("profiles")
    .select("nickname, role, visible, theme, reduce_motion, onboarded_at, muted_until, last_place")
    .eq("id", claims.sub)
    .maybeSingle();
  if (error) throw new Error(`profile: ${error.code}`);
  if (!p) return null;
  return {
    id: claims.sub,
    email: claims.email as string,
    nickname: p.nickname,
    isAdmin: p.role === "admin",
    visible: p.visible,
    theme: p.theme,
    reduceMotion: p.reduce_motion,
    onboarded: !!p.onboarded_at,
    mutedUntil:
      p.muted_until && (p.muted_until === "infinity" || new Date(p.muted_until) > new Date())
        ? p.muted_until
        : null,
    lastPlace: p.last_place,
  };
});

export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  if (!user.onboarded)
    redirect(`/onboarding?next=${encodeURIComponent((await headers()).get("x-address") ?? "/")}`);
  return user;
}

/** Tells students on a shared computer apart without sending the browser a user id. Nicknames can repeat. */
export const draftOwner = (user: User) =>
  createHash("sha256").update(`drafts:${user.id}`).digest("base64url").slice(0, 16);

/** Everyone who isn't an admin gets the same 404 as a page that doesn't exist. */
export async function requireAdmin(): Promise<User> {
  const user = await getUser();
  if (!user?.isAdmin) notFound();
  return user;
}
