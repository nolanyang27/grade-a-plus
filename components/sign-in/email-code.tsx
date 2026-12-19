"use client";
import { useActionState } from "react";
import { emailCode, type CodeState } from "@/app/actions/account";

export function EmailCode({ next }: { next: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(emailCode, {
    step: "email",
    email: "",
  });
  return (
    <form action={action} className="mt-2">
      <input type="hidden" name="next" value={next} />
      <p id="sign-in-help" className="text-muted">
        {state.step === "email"
          ? "We'll email you a 6-digit code. If it's your first time here, entering the code creates your account. There's no password."
          : `We sent it to ${state.email}. It expires in 10 minutes.`}
      </p>
      <label className="mt-8 block">
        <span className="mb-1.5 block font-semibold">
          {state.step === "email" ? "School email" : "6-digit code"}
        </span>
        {state.step === "email" ? (
          <input
            key="email"
            name="email"
            type="email"
            required
            autoFocus
            autoComplete="email"
            aria-describedby="sign-in-help"
            defaultValue={state.email}
            placeholder="you@bcp.org"
            className="field"
          />
        ) : (
          <input
            key="code"
            name="code"
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-describedby="sign-in-help"
            maxLength={7}
            className="field num text-20 tracking-widest"
          />
        )}
      </label>
      {state.error && (
        <p role="alert" className="text-danger mt-2">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="btn btn-primary mt-4 w-full">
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
