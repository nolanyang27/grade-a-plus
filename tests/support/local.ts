// Shared helpers for tests that need a database. They refuse to run against anything but this computer.
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.SUPABASE_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(URL.canParse(url) ? new URL(url).hostname : "")) {
  throw new Error("These tests create and delete users, so they only run on local Supabase.");
}
const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, options);
export const anon = () => createClient(url, process.env.SUPABASE_PUBLISHABLE_KEY!, options);

export type TestUser = { id: string; email: string; password: string; client: SupabaseClient };

export async function makeUser(name: string, profile: Record<string, unknown> = {}): Promise<TestUser> {
  const email = `test-${name}-${randomBytes(4).toString("hex")}@bcp.org`;
  const password = randomBytes(12).toString("hex");
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `${name} Tester` },
  });
  if (error) throw error;
  const update = { onboarded_at: new Date().toISOString(), ...profile };
  const saved = await admin.from("profiles").update(update).eq("id", data.user.id);
  if (saved.error) throw saved.error;
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const client = anon();
  const session = await client.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: "magiclink",
  });
  if (session.error) throw session.error;
  return { id: data.user.id, email, password, client };
}

export const removeUser = (user: TestUser) => admin.auth.admin.deleteUser(user.id);
