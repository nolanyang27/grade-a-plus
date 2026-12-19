import type { QueueComment } from "./queue";

export type CommentAction = "hide" | "unhide" | "dismiss" | "delete";
/** What a button's page showed when it was drawn: the comment's status, and whether it had open reports. */
export type Seen = { status: QueueComment["status"]; reported: boolean };

export const HANDLED = "Another admin already handled this. Reload the page.";

/** Why an action shouldn't run any more, or null. `now` is null when the comment is gone, which only admins can do. */
export function staleReason(action: CommentAction, seen: Seen, now: Seen | null): string | null {
  if (!now) return HANDLED;
  if (now.status === "deleted" && (seen.status !== "deleted" || action !== "dismiss"))
    return "Its author already deleted this comment. Reload the page.";
  if (seen.status === "visible" && now.status === "hidden" && now.reported)
    return "This was already hidden, after three reports. Reload the page.";
  const changed = seen.status !== now.status || (seen.reported && !now.reported);
  const pointless =
    (action === "hide" && now.status !== "visible") ||
    (action === "unhide" && now.status !== "hidden") ||
    (action === "dismiss" && !now.reported);
  return changed || pointless ? HANDLED : null;
}
