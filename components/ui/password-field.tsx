"use client";
import { useEffect, useRef, useState } from "react";

/** A password input with a Show button. Pasting works, and nothing is cut short, because there's no maxLength. */
export function PasswordField({
  name,
  label,
  autoComplete,
  hint,
  error,
  isNew,
}: {
  /** Also its id. */
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  hint?: string;
  error?: string;
  isNew?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Browsers offer to save what's typed in a password input, so it's one again by the time the form is sent.
  useEffect(() => {
    const form = input.current!.form!;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);
  return (
    <div className="mt-5">
      <label htmlFor={name} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          ref={input}
          id={name}
          name={name}
          type={shown ? "text" : "password"}
          required
          minLength={isNew ? 10 : undefined}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={`${name}-hint ${name}-error`}
          className="field pr-20"
        />
        <button
          type="button"
          aria-controls={name}
          onClick={() => setShown(!shown)}
          className="text-muted hover:text-text absolute inset-y-0 right-0 min-h-11 px-4"
        >
          {shown ? "Hide" : "Show"}
          <span className="sr-only"> {label.toLowerCase()}</span>
        </button>
      </div>
      {hint && (
        <p id={`${name}-hint`} className="text-muted mt-1.5">
          {hint}
        </p>
      )}
      <FieldError name={name} error={error} />
    </div>
  );
}

/** Always there, so a screen reader announces a message that shows up in it. */
export const FieldError = ({ name, error }: { name: string; error?: string }) => (
  <p id={`${name}-error`} role="alert" className="text-danger mt-1.5 empty:hidden">
    {error}
  </p>
);
