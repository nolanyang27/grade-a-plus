import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";

/** The class name and note a student typed. Nothing that says who asked goes in the email. */
export type ClassAsk = { name: string; note: string };

type Mail = { from: string; to: string; subject: string; text: string };

/** Resend's shared sender. It only delivers to the address that owns the Resend account, which is all we need. */
const SENDER = "Bellcurve <onboarding@resend.dev>";

/**
 * The email an admin gets for a class request, or null when sending isn't set up. The address and key live only in
 * the host's settings, never in the repo. Plain text, so nothing a student types can turn into a link or markup.
 */
export function classAskMail(ask: ClassAsk, vars: { to?: string; site?: string }): Mail | null {
  const to = vars.to?.trim();
  if (!to || !z.email().safeParse(to).success) return null;
  const lines = [`Someone asked for a class: ${ask.name}`];
  if (ask.note) lines.push("", "Their note:", ask.note);
  if (vars.site) lines.push("", `See every request: ${new URL("/admin/requests", vars.site).href}`);
  return { from: SENDER, to, subject: `Class request: ${ask.name}`, text: lines.join("\n") };
}

/** Best effort. A request is already saved before this runs, and a failed email never shows the student an error. */
export async function sendClassAskMail(ask: ClassAsk): Promise<void> {
  const { RESEND_API_KEY: key, REQUEST_EMAIL_TO: to, SITE_URL: site } = env();
  const mail = key ? classAskMail(ask, { to, site }) : null;
  if (!mail) return;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(mail),
      signal: AbortSignal.timeout(8000),
    });
    // Only the status is logged. The address, key, and what the student wrote stay out of the logs.
    if (!res.ok) console.error("Class request email failed:", res.status);
  } catch {
    console.error("Class request email failed: no response");
  }
}
