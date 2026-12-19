"use client";
import { X } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { dismissAnnouncement } from "@/app/actions/account";

export function Announcement({ id, title, body }: { id: number; title: string; body: string }) {
  const [hidden, hide] = useOptimistic(false);
  const [, start] = useTransition();
  if (hidden) return null;
  return (
    <section
      aria-label="Announcement"
      className="rounded-card bg-surface mt-6 flex items-start gap-4 border py-4 pr-2 pl-5"
    >
      <div className="min-w-0 flex-1 wrap-break-word">
        <h2 className="text-15">{title}</h2>
        <p className="mt-1 whitespace-pre-line">{body}</p>
      </div>
      <button
        type="button"
        aria-label="Dismiss announcement"
        className="text-muted hover:text-text -mt-2 grid size-11 shrink-0 place-items-center"
        onClick={() => {
          document.getElementById("greeting")?.focus();
          start(async () => {
            hide(true);
            await dismissAnnouncement(id);
          });
        }}
      >
        <X size={18} strokeWidth={1.5} aria-hidden />
      </button>
    </section>
  );
}
