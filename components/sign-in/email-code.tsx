"use client";
import { useActionState, useState } from "react";
import { emailCode, type CodeState } from "@/app/actions/account";

export function EmailCode({ next }: { next: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<CodeState, FormData>(emailCode, {
    step: "email",
    email: "",
  });
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="link text-muted mt-6 min-h-11 w-full text-center"
      >
        Use an email code instead
      </button>
    );
  return (
    <form action={action} className="mt-6 border-t pt-6">
      <input type="hidden" name="next" value={next} />
      {state.step === "email" ? (
        <label className="block">
          <span className="mb-1.5 block font-semibold">School email</span>
          <input
            key="email"
            name="email"
            type="email"
            required
            autoFocus
            autoComplete="email"
            defaultValue={state.email}
            placeholder="you@bcp.org"
            className="field"
          />
        </label>
      ) : (
        <label className="block">
          <span className="mb-1.5 block font-semibold">6-digit code</span>
          <span className="text-muted mb-3 block">
            We sent it to {state.email}. It expires in 10 minutes.
          </span>
          <input
            key="code"
            name="code"
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            className="field num text-20 tracking-widest"
          />
        </label>
      )}
      {state.error && (
        <p role="alert" className="text-danger mt-2">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="btn mt-4 w-full">
        {pending ? "One moment" : state.step === "email" ? "Send code" : "Sign in"}
      </button>
      {state.step === "code" && (
        <button
          name="again"
          value="1"
          formNoValidate
          disabled={pending}
          className="btn btn-quiet text-muted mt-1 w-full"
        >
          Send a new code
        </button>
      )}
      {state.step === "code" && (
        <button
          name="change"
          value="1"
          formNoValidate
          disabled={pending}
          className="btn btn-quiet text-muted mt-1 w-full"
        >
          Change email
        </button>
      )}
    </form>
  );
}
