import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmailCode } from "@/components/sign-in/email-code";
import { PlainShell } from "@/components/shell/shell";
import { getUser } from "@/lib/auth";
import { emailCodeEnabled } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  domain: "Grade A+ is only for @bcp.org accounts. Try again with your school account.",
  closed: "Sign-in isn't open yet. Check back soon.",
  slow: "Slow down a little and try again in a minute.",
  approval: "The school has to approve Grade A+ first. Until it does, you can't sign in with Microsoft.",
  declined:
    'Microsoft sign-in didn\'t finish. If it said "Need admin approval," the school has to approve Grade A+ first.',
  microsoft: "Microsoft sign-in didn't finish. Try again.",
};

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const { next, error } = await searchParams;
  const target = safeNext(next);
  if (await getUser()) redirect(target);
  const message = typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null;
  const microsoft = (extra = "") => `/auth/microsoft?next=${encodeURIComponent(target)}${extra}`;
  return (
    <PlainShell>
      <div className="mx-auto w-full max-w-sm px-5 py-20">
        <h1 className="text-28">{error === "domain" ? "That isn't a school account" : "Sign in"}</h1>
        <p role={message ? "alert" : undefined} className={`mt-2 ${message ? "" : "text-muted"}`}>
          {message ?? "Use your @bcp.org Outlook account."}
        </p>
        {/* Plain links, not next/link: prefetching would start a sign-in. */}
        <a href={microsoft(error === "domain" ? "&switch=1" : "")} className="btn btn-primary mt-8 w-full">
          {error === "domain" ? "Use your school account" : "Continue with Microsoft"}
        </a>
        {error !== "domain" && (
          <a href={microsoft("&switch=1")} className="btn btn-quiet mt-2 w-full">
            Use a different account
          </a>
        )}
        {emailCodeEnabled() && <EmailCode next={target} />}
      </div>
    </PlainShell>
  );
}
