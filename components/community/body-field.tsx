"use client";
import { useId, type Ref } from "react";
import { size } from "@/lib/community/harm";
import { MAX_LENGTH, SUPPORT, tooLong } from "@/lib/community/limits";
import { SupportPanel } from "./support-panel";

/** Text past the limit stays in the box, so nothing a student pasted is lost without them knowing. */
export function BodyField({
  label,
  value,
  onChange,
  error,
  ref,
  max = MAX_LENGTH,
  required = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string;
  ref?: Ref<HTMLTextAreaElement>;
  max?: number;
  required?: boolean;
}) {
  const id = useId();
  const length = size(value);
  const over = length > max;
  const shown = error || (over ? tooLong(max) : "");
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        required={required}
        aria-describedby={`${id}-count ${id}-error`}
        aria-invalid={!!shown && shown !== SUPPORT}
        className="field block"
      />
      <div className={`mt-1 flex ${shown === SUPPORT ? "flex-col-reverse gap-1" : "justify-between gap-4"}`}>
        <div id={`${id}-error`} role="alert" className="text-danger">
          {shown === SUPPORT ? <SupportPanel /> : shown}
        </div>
        <p
          id={`${id}-count`}
          className={`num text-13 shrink-0 text-right ${over ? "text-danger font-semibold" : "text-muted"}`}
        >
          {length}/{max}
        </p>
      </div>
    </div>
  );
}
