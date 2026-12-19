import type { Confirm } from "@/components/admin/controls";

const CANT = "can't post, reply, or edit comments";

export function muteConfirm(nickname: string): Confirm {
  return {
    title: `Mute ${nickname}?`,
    text: "They can still study and read comments. You can unmute them on the Students page.",
    button: "Mute",
    danger: "confirm",
    fields: [
      {
        name: "days",
        label: "For how long?",
        kind: "select",
        options: [
          { value: "1", label: "1 day", help: `They ${CANT} for 1 day.` },
          { value: "7", label: "7 days", help: `They ${CANT} for 7 days.` },
          {
            value: "permanent",
            label: "Permanently",
            help: `They ${CANT} until an admin unmutes them. Deleting their account and signing up again doesn't lift it.`,
          },
        ],
      },
      {
        name: "note",
        label: "Why? The student can read this in their data download, so don't name anyone else.",
        kind: "textarea",
        max: 300,
        required: true,
      },
    ],
  };
}

/** "Muted permanently", "Muted until Dec 20, 3:05 PM", or null. */
export function muteStatus(until: string | null, now = Date.now()): string | null {
  if (!until) return null;
  if (until === "infinity") return "Muted permanently";
  const end = new Date(until);
  if (end.getTime() <= now) return null;
  return `Muted until ${end.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  })}`;
}
