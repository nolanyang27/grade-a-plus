import type { Metadata } from "next";

export const metadata: Metadata = { title: "Try again" };

/** proxy.ts shows this at whatever address was asked for when it can't tell who's signed in. */
export default function Unavailable() {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-24">
      <h1 className="text-28">This page didn&apos;t load</h1>
      <p className="text-muted mt-2">Something went wrong. Try again, or come back in a minute.</p>
      {/* An empty address is the page the student asked for. */}
      <a href="" className="btn mt-6">
        Try again
      </a>
    </main>
  );
}
