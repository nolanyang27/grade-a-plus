const ACTIONS: Record<string, string> = {
  auto_hide: "Hidden automatically",
  hide: "Hid a comment",
  unhide: "Unhid a comment",
  dismiss: "Dismissed the reports",
  delete: "Deleted a comment",
  mute_1d: "Muted for 1 day",
  mute_7d: "Muted for 7 days",
  mute_permanent: "Muted permanently",
  unmute: "Unmuted",
  report_fixed: "Marked a mistake as fixed",
  report_not_a_mistake: "Marked as not a mistake",
  rename: "Changed a nickname",
  reset_xp: "Reset XP",
  reset_password: "Set a temporary password",
  announcement_set: "Posted an announcement",
  announcement_clear: "Took down the announcement",
  feedback_read: "Marked feedback as read",
  class_open: "Moved a class request back",
  class_planned: "Marked a class as planned",
  class_added: "Marked a class as added",
  class_declined: "Turned down a class",
};
export const actionLabel = (action: string) => ACTIONS[action] ?? action;

export type LogTarget =
  | { type: "comment" | "report" | "feedback" | "class"; id: number }
  | { type: "user"; id: string }
  | { type: "other" };

export function parseTarget(target: string): LogTarget {
  const [, type, id] = /^(comment|report|feedback|class|user):([\w-]+)$/.exec(target) ?? [];
  if (type === "user") return { type, id: id! };
  if (
    (type === "comment" || type === "report" || type === "feedback" || type === "class") &&
    /^\d+$/.test(id!)
  )
    return { type, id: Number(id) };
  return { type: "other" };
}
