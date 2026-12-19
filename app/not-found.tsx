import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-24">
      <h1 className="text-28">That page doesn&apos;t exist</h1>
      <p className="text-muted mt-2">The link may be old, or the address has a typo.</p>
      <Link href="/" className="btn mt-6">
        Go home
      </Link>
    </main>
  );
}
