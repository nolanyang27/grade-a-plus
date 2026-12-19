"use client";
import { useActionState, useEffect } from "react";
import { createAccount, signIn, type SignInState } from "@/app/actions/sign-in";
import { FieldError, PasswordField } from "@/components/ui/password-field";

/** Signs in, or makes an account when `create` is set. */
export function AccountForm({ next, create }: { next: string; create?: "code" | "open" }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(create ? createAccount : signIn, {
    email: "",
  });
  const errorOn = (field: SignInState["field"]) => (state.field === field ? state.error : undefined);
  useEffect(() => {
    if (state.field) document.getElementById(state.field)?.focus();
  }, [state]);
  return (
    <form
      action={action}
      // React empties a form once its action has answered. Keep what they typed, so a small mistake is a small fix.
      onReset={(e) => e.preventDefault()}
      onSubmit={(e) => pending && e.preventDefault()}
      className="mt-8"
    >
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email" className="mb-1.5 block font-semibold">
        School email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        required
        autoFocus
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={state.email}
        placeholder="you@bcp.org"
        aria-invalid={state.field === "email"}
        aria-describedby="email-hint email-error"
        className="field"
      />
      {create && (
        <p id="email-hint" className="text-muted mt-1.5">
          Use your own. Other people on the site never see it.
        </p>
      )}
      <FieldError name="email" error={errorOn("email")} />
      <PasswordField
        name="password"
        label="Password"
        autoComplete={create ? "new-password" : "current-password"}
        isNew={!!create}
        hint={
          create
            ? "At least 10 characters. Three or four random words work well. Save it somewhere, because we can't email you a new one."
            : undefined
        }
        error={errorOn("password")}
      />
      {create === "code" && (
        <div className="mt-5">
          <label htmlFor="code" className="mb-1.5 block font-semibold">
            Join code
          </label>
          <input
            id="code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={state.field === "code"}
            aria-describedby="code-hint code-error"
            className="field"
          />
          <p id="code-hint" className="text-muted mt-1.5">
            The Grade A+ team gives this out at school.
          </p>
          <FieldError name="code" error={errorOn("code")} />
        </div>
      )}
      <p role="alert" className="text-danger mt-4 empty:hidden">
        {!state.field && state.error}
      </p>
      {/* aria-disabled, because `disabled` would drop keyboard focus while the form is sent. */}
      <button aria-disabled={pending} className="btn btn-primary mt-6 w-full">
        {pending ? "One moment" : create ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
