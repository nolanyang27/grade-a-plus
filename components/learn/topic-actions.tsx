"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { markReviewed } from "@/app/actions/learn";
import { useToast } from "@/components/ui/toast";
import { NOT_SAVED } from "@/lib/messages";

export function TopicActions({
  topicId,
  reviewed,
  practice,
  plain,
}: {
  topicId: string;
  reviewed: boolean;
  practice: string | null;
  plain: string;
}) {
  const [shown, setShown] = useOptimistic(reviewed);
  const [, start] = useTransition();
  const toast = useToast();
  return (
    <div className="no-print flex flex-wrap gap-3">
      {practice && (
        <Link href={practice} className="btn btn-primary">
          Practice this topic
        </Link>
      )}
      <button
        type="button"
        aria-pressed={shown}
        className="btn"
        onClick={() =>
          start(async () => {
            setShown(!shown);
            const result = await markReviewed(topicId, !shown).catch(() => ({ error: NOT_SAVED }));
            if ("error" in result) toast(result.error);
          })
        }
      >
        {shown && <Check size={18} strokeWidth={1.5} aria-hidden />}
        {shown ? "Reviewed" : "Mark as reviewed"}
      </button>
      <button
        type="button"
        className="btn btn-quiet"
        onClick={() =>
          navigator.clipboard.writeText(plain).then(
            () => toast("Notes copied."),
            () => toast("Your browser blocked copying. Select the text instead."),
          )
        }
      >
        Copy notes
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => print()}>
        Print
      </button>
    </div>
  );
}
