"use client";
import { useState, useTransition } from "react";
import { setCourse } from "@/app/actions/account";
import { useToast } from "@/components/ui/toast";
import { NOT_SAVED, PAST_DATE } from "@/lib/messages";

/** Picks the next test's date right where the plan shows up. The same date is in Settings. */
export function TestDate({ course, date, today }: { course: string; date: string | null; today: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const save = (testDate: string | null) =>
    start(async () => {
      setError("");
      const result = await setCourse({ course, on: true, testDate }).catch(() => ({ error: NOT_SAVED }));
      if ("error" in result) setError(result.error);
      else toast("Test date saved.");
    });
  return (
    <div>
      <label className="flex items-center gap-3">
        <span className="text-muted">Test date</span>
        <input
          type="date"
          min={today}
          defaultValue={date ?? ""}
          aria-invalid={!!error}
          aria-describedby="test-date-error"
          aria-busy={pending}
          className="field w-auto"
          // Typing a year passes through 0002, 0020, and 0202, so a past date waits until they leave the field.
          onChange={({ target }) => !target.validity.rangeUnderflow && save(target.value || null)}
          onBlur={({ target }) => setError(target.validity.rangeUnderflow ? PAST_DATE : "")}
        />
      </label>
      <p id="test-date-error" role="alert" className="text-danger mt-1 empty:hidden">
        {error}
      </p>
    </div>
  );
}
