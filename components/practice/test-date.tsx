"use client";
import { useRef, useState, useTransition } from "react";
import { setCourse } from "@/app/actions/account";
import { useToast } from "@/components/ui/toast";
import { NOT_SAVED, PAST_DATE } from "@/lib/messages";

/** Picks the next test's date right where the plan shows up. The same date is in Settings. */
export function TestDate({ course, date, today }: { course: string; date: string | null; today: string }) {
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sent = useRef(date ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  function save(next: string) {
    if (next === sent.current) return;
    const before = sent.current;
    sent.current = next;
    start(async () => {
      setError("");
      const result = await setCourse({ course, on: true, testDate: next || null }).catch(() => ({
        error: NOT_SAVED,
      }));
      if ("error" in result) {
        sent.current = before;
        setError(result.error);
      } else toast(next ? "Test date saved." : "Test date cleared.");
    });
  }
  function clear() {
    input.current!.value = "";
    // Not the field: focusing it can open the picker again on a phone.
    box.current!.focus();
    save("");
  }
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label="Test date" className="outline-none">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-3">
          <span className="text-muted">Test date</span>
          <input
            ref={input}
            type="date"
            min={today}
            defaultValue={date ?? ""}
            aria-invalid={!!error}
            aria-describedby="test-date-error"
            aria-busy={pending}
            className="field w-auto"
            // These wait until they leave the field: a half-typed date, a past one (typing a year passes through 0002
            // and 0020), and today, which iPhones fill in by themselves as soon as the picker opens.
            onChange={({ target }) =>
              target.value && target.value !== today && !target.validity.rangeUnderflow && save(target.value)
            }
            onBlur={({ target }) => {
              setError(target.validity.rangeUnderflow ? PAST_DATE : "");
              if (target.validity.valid) save(target.value);
            }}
          />
        </label>
        {date && (
          <button type="button" className="btn btn-quiet" disabled={pending} onClick={clear}>
            Clear
          </button>
        )}
      </div>
      <p id="test-date-error" role="alert" className="text-danger mt-1 empty:hidden">
        {error}
      </p>
    </div>
  );
}
