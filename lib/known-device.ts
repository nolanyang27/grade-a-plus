import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { cookieOptions } from "@/lib/supabase/cookies";

// A browser that has signed in to an account before gets its own count of tries for it. So a classmate who keeps
// guessing a password uses up the tries for new devices, and can't lock the student out of their own.
const NAME = "known";
const mark = (email: string) =>
  createHmac("sha256", `known-device:${env().SUPABASE_SECRET_KEY}`).update(email).digest("base64url");

export async function isKnownDevice(email: string): Promise<boolean> {
  const given = Buffer.from((await cookies()).get(NAME)?.value ?? "");
  const right = Buffer.from(mark(email));
  return given.length === right.length && timingSafeEqual(given, right);
}

export const rememberDevice = async (email: string) =>
  void (await cookies()).set(NAME, mark(email), cookieOptions);
export const forgetDevice = async () => void (await cookies()).delete(NAME);
