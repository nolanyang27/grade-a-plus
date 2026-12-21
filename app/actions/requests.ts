"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { actor, BAD_INPUT, type Failure } from "@/lib/action";
import { needsSupport, size } from "@/lib/community/harm";
import { SUPPORT, tooLong } from "@/lib/community/limits";
import { normalize } from "@/lib/community/text";
import { getCourses } from "@/lib/content";
import { sendClassAskMail } from "@/lib/request-alert";
import { classKey, MAX_CLASS, MAX_CLASS_NOTE, whyNotSent } from "@/lib/requests";
import { rpc } from "@/lib/supabase/admin";

const Input = z.object({ name: z.string().max(400), note: z.string().max(4000) });

/**
 * Asks for a class, or adds a vote if someone already did. The answer is the same either way, so nobody learns what
 * other students asked for. Only admins read the words, so they aren't filtered the way comments are.
 */
export async function requestClass(input: z.input<typeof Input>): Promise<Failure | { ok: true }> {
  const user = await actor();
  if ("error" in user) return user;
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { error: BAD_INPUT };
  const name = normalize(parsed.data.name).replace(/\n/g, " ");
  const note = normalize(parsed.data.note);
  if (needsSupport(name) || needsSupport(note)) return { error: SUPPORT };
  if (size(name) < 2 || !/\p{L}/u.test(name)) return { error: "Write the name of the class first." };
  if (size(name) > MAX_CLASS) return { error: tooLong(MAX_CLASS) };
  if (size(note) > MAX_CLASS_NOTE) return { error: tooLong(MAX_CLASS_NOTE) };
  const key = classKey(name);
  const here = (await getCourses()).find((c) => [c.title, c.shortTitle].some((t) => classKey(t) === key));
  if (here) return { error: `${here.title} is already on this page.` };
  const { error } = await rpc<{ error?: string }>("request_class", {
    p_user: user.id,
    p_name: name,
    p_key: key,
    p_note: note,
  });
  if (error) return { error: whyNotSent(error, "You already requested that course.") };
  revalidatePath("/courses");
  after(() => sendClassAskMail({ name, note }));
  return { ok: true };
}
