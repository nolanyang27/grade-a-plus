"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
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
