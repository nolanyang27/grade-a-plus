import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | undefined;
/** Skips row-level security. Call it only after requireUser() or requireAdmin(), with ids from that result. */
export const adminClient = () =>
  (client ??= createClient(env().SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));

export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await adminClient().rpc(name, args);
  if (error) throw new Error(`${name}: ${error.code} ${error.message}`, { cause: error });
  return data as T;
}
