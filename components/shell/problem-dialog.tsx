"use client";
import { usePathname } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { sendFeedback } from "@/app/actions/account";
import { BodyField } from "@/components/community/body-field";
import { SentWithSupport } from "@/components/community/support-panel";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { needsSupport, size } from "@/lib/community/harm";
import { NOT_SAVED } from "@/lib/messages";
import { MAX_MESSAGE } from "@/lib/requests";

export type ProblemDialogProps = { open: boolean; onClose: () => void };

export function ProblemDialog({ open, onClose }: ProblemDialogProps) {
  const page = usePathname();
  // Kept here, not inside the dialog, so Escape or a stray tap outside doesn't lose what was typed.
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const field = useRef<HTMLTextAreaElement>(null);
  const toast = useToast();
  return (
    <Dialog
      open={open}
      onClose={() => {
        setError("");
        setSent(false);
        onClose();
      }}
      title="Report a problem"
    >
      {sent ? (
        <SentWithSupport
          onDone={() => {
            setSent(false);
            onClose();
          }}
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pending || size(message) > MAX_MESSAGE) return;
            start(async () => {
              const result = await sendFeedback(message, page).catch(() => ({ error: NOT_SAVED }));
              if ("error" in result) {
                setError(result.error);
                return field.current?.focus();
              }
              setError("");
              setMessage("");
              if (needsSupport(message)) return setSent(true);
              onClose();
              toast("Thanks. We'll take a look.");
            });
          }}
        >
          <BodyField
            label="What's wrong?"
            value={message}
            onChange={(text) => {
              setMessage(text);
              setError("");
            }}
            error={error}
            ref={field}
            max={MAX_MESSAGE}
          />
          <p className="text-muted mt-2">
            We&apos;ll also see which page you&apos;re on. If a question or a fact is wrong, use &quot;Report
            a mistake&quot; next to it instead.
          </p>
          <button disabled={!message.trim()} aria-disabled={pending} className="btn btn-primary mt-5 w-full">
            {pending ? "Sending" : "Send report"}
          </button>
        </form>
      )}
    </Dialog>
  );
}
