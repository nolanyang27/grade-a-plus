"use client";
import { useActionState, useEffect } from "react";
import { changePassword, type PasswordState } from "@/app/actions/sign-in";
import { PasswordField } from "@/components/ui/password-field";
import { useToast } from "@/components/ui/toast";

/** In Settings, and on the page a student gets after a temporary password. There, `next` is where they go after. */
export function ChangePassword({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});
  const toast = useToast();
  useEffect(() => {
    if (state.field) document.getElementById(state.field)?.focus();
    if (state.done) toast("Password changed. Your other devices are signed out.");
  }, [state, toast]);
  return (
    <form
      action={action}
      onReset={(e) => e.preventDefault()}
      onSubmit={(e) => pending && e.preventDefault()}
      className="max-w-sm"
    >
      {next !== undefined && <input type="hidden" name="next" value={next} />}
      {/* A new key empties both fields after a change. */}
      <div key={state.done}>
        <PasswordField
          name="current"
          label={next === undefined ? "Current password" : "Temporary password"}
          autoComplete="current-password"
          error={state.field === "current" ? state.error : undefined}
        />
        <PasswordField
          name="password"
          label="New password"
          autoComplete="new-password"
          isNew
          hint="At least 10 characters. Three or four random words work well."
          error={state.field === "password" ? state.error : undefined}
        />
      </div>
      <p role="alert" className="text-danger mt-4 empty:hidden">
        {!state.field && state.error}
      </p>
      <button
        aria-disabled={pending}
        className={`btn mt-6 ${next === undefined ? "" : "btn-primary w-full"}`}
      >
        {pending ? "Saving" : "Change password"}
      </button>
    </form>
  );
}
