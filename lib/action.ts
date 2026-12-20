import "server-only";
import { getUser, type User } from "@/lib/auth";
import { DAY_LIMIT, NOT_SAVED, SIGNED_OUT, SLOW_DOWN } from "@/lib/messages";
import { allow, isDaily } from "@/lib/rate-limit";
import { userClient } from "@/lib/supabase/server";
import { isTemporary } from "@/lib/supabase/session";

export { BAD_INPUT, NOT_SAVED, SIGNED_OUT, SLOW_DOWN } from "@/lib/messages";

export type Failure = { error: string };
type Limit = Parameters<typeof allow>[0];

/**
 * The same checks as `actor`, with one read of the student's own data made at the same time. `read` gets the id from
 * the verified token and must not change anything, because its result is thrown away when a check fails.
 */
export async function actorAnd<T>(
  limit: Limit | undefined,
  read: (id: string) => Promise<T> | T,
): Promise<{ user: User; value: T } | Failure> {
  // Checks the token's signature here, without a call, so the id is safe to use before the profile arrives.
  const { data, error } = await (await userClient()).auth.getClaims();
  if (isTemporary(error)) return { error: NOT_SAVED };
  const id = data?.claims.sub;
  if (!id) return { error: SIGNED_OUT };
  const [user, any, own, value] = await Promise.all([
    getUser(),
    allow("any", id),
    limit ? allow(limit, id) : true,
    read(id),
  ]);
  if (!user || user.id !== id || !user.onboarded) return { error: SIGNED_OUT };
  if (!any) return { error: SLOW_DOWN };
  return own ? { user, value } : { error: limit && isDaily(limit) ? DAY_LIMIT : SLOW_DOWN };
}

/** Every Server Action starts here: who is this, have they onboarded, and are they going too fast? */
export async function actor(limit?: Limit): Promise<User | Failure> {
  const checked = await actorAnd(limit, () => null);
  return "error" in checked ? checked : checked.user;
}
