"use client";
import { Check, Plus } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { setCourse } from "@/app/actions/account";
import { useToast } from "@/components/ui/toast";
import { NOT_SAVED } from "@/lib/messages";

export function CourseToggle({
  course,
  title,
  on,
  compact,
}: {
  course: string;
  title: string;
  on: boolean;
  /** A small square button for the course tiles. */
  compact?: boolean;
}) {
  const [shown, setShown] = useOptimistic(on);
  const [, start] = useTransition();
  const toast = useToast();
  return (
    <button
      type="button"
      className={
        compact
          ? "press rounded-btn border-control hover:border-text relative z-10 grid size-11 shrink-0 place-items-center border"
          : "btn"
      }
      title={compact ? (shown ? "Remove" : "Add to my courses") : undefined}
      aria-label={shown ? `Remove: ${title}` : `Add to my courses: ${title}`}
      onClick={() =>
        start(async () => {
          setShown(!shown);
          const result = await setCourse({ course, on: !shown }).catch(() => ({ error: NOT_SAVED }));
          toast(
            "error" in result
              ? result.error
              : shown
                ? "Removed. Your progress is kept."
                : "Added to your courses.",
          );
        })
      }
    >
      {!compact ? (
        shown ? (
          "Remove"
        ) : (
          "Add to my courses"
        )
      ) : shown ? (
        <Check size={20} strokeWidth={2} aria-hidden className="text-accent" />
      ) : (
        <Plus size={20} strokeWidth={1.75} aria-hidden />
      )}
    </button>
  );
}
