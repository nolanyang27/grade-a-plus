"use client";
import { useOptimistic, useTransition } from "react";
import { setCourse } from "@/app/actions/account";
import { useToast } from "@/components/ui/toast";
import { NOT_SAVED } from "@/lib/messages";

export function CourseToggle({ course, title, on }: { course: string; title: string; on: boolean }) {
  const [shown, setShown] = useOptimistic(on);
  const [, start] = useTransition();
  const toast = useToast();
  return (
    <button
      type="button"
      className="btn"
      aria-label={shown ? `Remove ${title} from my courses` : `Add ${title} to my courses`}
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
      {shown ? "Remove" : "Add to my courses"}
    </button>
  );
}
