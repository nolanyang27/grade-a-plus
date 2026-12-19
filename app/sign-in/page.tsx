import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmailCode } from "@/components/sign-in/email-code";
import { PlainShell } from "@/components/shell/shell";
import { getUser } from "@/lib/auth";
import { emailCodeEnabled } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const target = safeNext((await searchParams).next);
  if (await getUser()) redirect(target);
  return (
    <PlainShell>
      <div className="mx-auto w-full max-w-sm px-5 py-20">
        {emailCodeEnabled() ? (
          <>
            <h1 className="text-28">Sign in or create an account</h1>
            <EmailCode next={target} />
          </>
        ) : (
          <>
            <h1 className="text-28">Sign-in isn&apos;t open yet.</h1>
            <p className="text-muted mt-2">Check back soon.</p>
          </>
        )}
      </div>
    </PlainShell>
  );
}
