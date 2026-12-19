"use client";
import { useId, type Ref } from "react";
import { MAX_LENGTH } from "@/lib/community/limits";

export function BodyField({
  label,
  value,
  onChange,
  error,
  ref,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string;
  ref?: Ref<HTMLTextAreaElement>;
  rows?: number;
}) {
  const id = useId();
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
        maxLength={MAX_LENGTH}
        rows={rows}
        required
        aria-describedby={`${id}-count ${id}-error`}
        aria-invalid={!!error}
        className="field block"
      />
      <div className="mt-1 flex justify-between gap-4">
        <p id={`${id}-error`} role="alert" className="text-danger">
          {error}
        </p>
        <p id={`${id}-count`} className="num text-13 text-muted shrink-0">
          {value.length}/{MAX_LENGTH}
        </p>
      </div>
    </div>
  );
}
