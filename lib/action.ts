import "server-only";
import { getUser, type User } from "@/lib/auth";
import { SIGNED_OUT, SLOW_DOWN } from "@/lib/messages";
import { allow } from "@/lib/rate-limit";

export { BAD_INPUT, NOT_SAVED, SIGNED_OUT, SLOW_DOWN } from "@/lib/messages";

export type Failure = { error: string };

/** Every Server Action starts here: who is this, have they onboarded, and are they going too fast? */
export async function actor(limit?: Parameters<typeof allow>[0]): Promise<User | Failure> {
  const user = await getUser();
  if (!user || !user.onboarded) return { error: SIGNED_OUT };
  const ok = await Promise.all([allow("any", user.id), ...(limit ? [allow(limit, user.id)] : [])]);
  return ok.every(Boolean) ? user : { error: SLOW_DOWN };
}
