"use client";
import { useState, useTransition } from "react";
import { reportMistake } from "@/app/actions/learn";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { NOT_SAVED } from "@/lib/messages";

const KINDS = {
  wrong: "A fact or answer is wrong",
  typo: "Typo",
  confusing: "It's confusing",
  broken: "Something is broken",
  other: "Something else",
};

export function ReportMistake({ target }: { target: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="link no-print text-13 text-muted inline-flex min-h-11 items-center"
      >
        Report a mistake
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Report a mistake">
        <form
          action={(form) =>
            start(async () => {
              const result = await reportMistake({
                target,
                kind: form.get("kind") as "wrong",
                message: String(form.get("message")),
              }).catch(() => ({ error: NOT_SAVED }));
              if ("error" in result) return setError(result.error);
              setError("");
              setOpen(false);
              toast("Thanks. We'll check it.");
            })
          }
        >
          <label className="block">
            <span className="mb-1.5 block font-semibold">What&apos;s the problem?</span>
            <select name="kind" className="field">
              {Object.entries(KINDS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-4 block">
            <span className="mb-1.5 block font-semibold">Details (optional)</span>
            <textarea name="message" rows={4} maxLength={500} className="field" />
          </label>
          {error && (
            <p role="alert" className="text-danger mt-3">
              {error}
            </p>
          )}
          <button disabled={pending} className="btn btn-primary mt-5 w-full">
            {pending ? "Sending" : "Send report"}
          </button>
        </form>
      </Dialog>
    </>
  );
}
