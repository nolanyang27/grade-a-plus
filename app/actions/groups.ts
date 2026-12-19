"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actor, BAD_INPUT, type Failure } from "@/lib/action";
import { checkGroupName, cleanCode } from "@/lib/group-input";
import { rpc } from "@/lib/supabase/admin";

const Text = z.string().max(200);
const TOO_MANY = "You can be in up to 20 groups. Leave one first.";
const WRONG_CODE = "That code doesn't match a group. Check it and try again.";

type Opened = { id: string } | { error: "not_found" | "full" | "too_many" };

/** Opens the group on success, so these only ever return what went wrong. */
export async function createGroup(input: string): Promise<Failure> {
  const user = await actor("groupCreate");
  if ("error" in user) return user;
  const parsed = Text.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const checked = checkGroupName(parsed.data);
  if ("error" in checked) return checked;
  const made = await rpc<Opened>("create_group", { p_user: user.id, p_name: checked.name });
  if ("error" in made) return { error: TOO_MANY };
  revalidatePath("/", "layout");
  redirect(`/groups/${made.id}`);
}

export async function joinGroup(input: string): Promise<Failure> {
  const user = await actor("groupJoin");
  if ("error" in user) return user;
  const parsed = Text.safeParse(input);
  const code = parsed.success && cleanCode(parsed.data);
  if (!code) return { error: WRONG_CODE };
  const joined = await rpc<Opened>("join_group", { p_user: user.id, p_code: code });
  if ("error" in joined)
    return {
      error: {
        not_found: WRONG_CODE,
        full: "That group is full. Groups can have up to 30 members.",
        too_many: TOO_MANY,
      }[joined.error],
    };
  revalidatePath("/", "layout");
  redirect(`/groups/${joined.id}`);
}

export async function leaveGroup(id: string): Promise<Failure> {
  const user = await actor();
  if ("error" in user) return user;
  if (!z.uuid().safeParse(id).success) return { error: BAD_INPUT };
  await rpc("leave_group", { p_user: user.id, p_group: id });
  revalidatePath("/", "layout");
  redirect("/groups");
}

/** The database checks that this student owns the group, here and in removeMember. */
export async function deleteGroup(id: string): Promise<Failure> {
  const user = await actor();
  if ("error" in user) return user;
  if (!z.uuid().safeParse(id).success) return { error: BAD_INPUT };
  if (!(await rpc<boolean>("delete_group", { p_user: user.id, p_group: id }))) return { error: BAD_INPUT };
  revalidatePath("/", "layout");
  redirect("/groups");
}

export async function removeMember(id: string, key: string): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = z.object({ id: z.uuid(), key: z.string().regex(/^[0-9a-f]{16}$/) }).safeParse({ id, key });
  if (!parsed.success) return { error: BAD_INPUT };
  const removed = await rpc<boolean>("remove_group_member", {
    p_user: user.id,
    p_group: parsed.data.id,
    p_key: parsed.data.key,
  });
  revalidatePath("/", "layout");
  return removed ? { ok: true } : { error: "That student isn't in the group anymore." };
}
