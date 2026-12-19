"use client";
import { usePathname, useSearchParams } from "next/navigation";

/** Signs in and comes straight back to this page. */
export function SignInLink() {
  const query = useSearchParams().toString();
  const here = usePathname() + (query && `?${query}`);
  return (
    <a href={`/sign-in?next=${encodeURIComponent(here)}`} className="btn btn-primary">
      Sign in
    </a>
  );
}
