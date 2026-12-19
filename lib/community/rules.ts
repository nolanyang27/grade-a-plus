import { NOT_SAVED } from "@/lib/messages";
import { beforeSending, isCruel } from "./harm";
import { hasContactInfo, isAbusive, normalize } from "./text";

export const CRUEL = "That could really hurt someone. Take it out and try again.";

/** The text as it will be saved, or why it can't be. Runs on every new comment, reply, and edit. */
export function checkBody(raw: string): { body: string } | { error: string } {
  const body = normalize(raw);
  if (!body) return { error: "Write something first." };
  const early = beforeSending(body);
  if (early) return { error: early };
  if (isCruel(body)) return { error: CRUEL };
  if (hasContactInfo(body))
    return { error: "Links and contact info aren't allowed. Take that part out and try again." };
  if (isAbusive(body)) return { error: "That language isn't allowed here. Reword it and try again." };
  return { body };
}

export function mutedMessage(until: string): string {
  if (until === "infinity")
    return "You can't post in Community. An admin turned off posting for your account.";
  const when = new Date(until).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  });
  return `You can't post until ${when}. An admin paused posting for your account.`;
}

const GONE = "That comment isn't there anymore.";
/** One plain sentence for each code the database functions return. */
export function explain(code: string, { isReply = false, mutedUntil = null as string | null } = {}): string {
  switch (code) {
    case "muted":
      return mutedMessage(mutedUntil ?? "infinity");
    case "not_onboarded":
      return "Finish setting up your account first.";
    case "topic_required":
      return "Pick the topic the mistake is in.";
    case "too_fast":
      return "Wait 20 seconds between posts.";
    case "daily_limit":
      return isReply
        ? "You've posted 20 replies today, which is the limit. Come back tomorrow."
        : "You've posted 10 comments today, which is the limit. Come back tomorrow.";
    case "duplicate":
      return "You just posted that. Say something new, or wait 10 minutes.";
    case "too_late":
      return "This comment can't be edited anymore.";
    case "not_found":
      return GONE;
    default:
      return NOT_SAVED;
  }
}
