"use client";
import { useEffect } from "react";
import { SIGNED_OUT } from "@/lib/messages";
import { whyFailed } from "@/lib/why-failed";

export function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // A button pressed after the session ended fails here, "Sign out" included. Only server errors have a digest.
  useEffect(() => {
    if (error.digest || location.pathname === "/sign-in") return;
    void whyFailed(error).then((why) => {
      const here = location.pathname + location.search;
      if (why.error === SIGNED_OUT) location.replace(`/sign-in?next=${encodeURIComponent(here)}`);
    });
  }, [error]);
  return (
    <div className="mx-auto w-full max-w-sm flex-1 px-5 py-24">
      <h1 className="text-28">This page didn&apos;t load</h1>
      <p className="text-muted mt-2">Something went wrong. Try again, or come back in a minute.</p>
      <button type="button" onClick={reset} className="btn mt-6">
        Try again
      </button>
    </div>
  );
}
