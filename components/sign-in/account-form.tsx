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
        aria-describedby="email-error"
        className="field"
      />
      <FieldError name="email" error={errorOn("email")} />
      {create && (
        <div className="mt-5">
          <label htmlFor="nickname" className="mb-1.5 block font-semibold">
            Username
          </label>
          <input
            id="nickname"
            name="nickname"
            required
            minLength={2}
            maxLength={24}
            // Not "username": password managers would save it as the login, and the login is the email.
            autoComplete="nickname"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={state.nickname}
            aria-invalid={state.field === "nickname"}
            aria-describedby="nickname-hint nickname-error"
            className="field"
          />
          <p id="nickname-hint" className="text-muted mt-1.5">
            Other people see it.
          </p>
          <FieldError name="nickname" error={errorOn("nickname")} />
        </div>
      )}
      <PasswordField
        name="password"
        label="Password"
        autoComplete={create ? "new-password" : "current-password"}
        isNew={!!create}
        hint={create ? "At least 8 characters. Not your school password." : undefined}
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
            Ask a Bellcurve admin.
          </p>
          <FieldError name="code" error={errorOn("code")} />
        </div>
      )}
      {create && state.sent && (
        <div className="mt-5 border-t pt-5">
          <label htmlFor="emailCode" className="mb-1.5 block font-semibold">
            Code from your email
          </label>
          <input
            id="emailCode"
            name="emailCode"
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={9}
            spellCheck={false}
            aria-invalid={state.field === "emailCode"}
            aria-describedby="emailCode-hint emailCode-error"
            className="field font-mono"
          />
          <p id="emailCode-hint" className="text-muted mt-1.5">
            We sent it to {state.email}. It can take a minute. Check spam too.
          </p>
          <FieldError name="emailCode" error={errorOn("emailCode")} />
        </div>
      )}
      <p role="alert" className="text-danger mt-4 empty:hidden">
        {!state.field && state.error}
      </p>
      {/* aria-disabled, because `disabled` would drop keyboard focus while the form is sent. */}
      <button aria-disabled={pending} className="btn btn-primary mt-6 w-full">
        {pending ? "One moment" : create ? "Create account" : "Sign in"}
      </button>
      {/* After the main button, so Enter in the code field creates the account instead of sending another code. */}
      {create && state.sent && (
        <button name="resend" value="1" formNoValidate aria-disabled={pending} className="btn mt-3 w-full">
          Send a new code
        </button>
      )}
    </form>
  );
}
