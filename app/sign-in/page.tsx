import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/sign-in/account-form";
import { PlainShell } from "@/components/shell/shell";
import { getSession } from "@/lib/auth";
import { signUpMode } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";

type Props = PageProps<"/sign-in">;
const isCreating = async ({ searchParams }: Props) => (await searchParams).view === "create";

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await isCreating(props)) ? "Create an account" : "Sign in" };
}

export default async function SignIn(props: Props) {
  const target = safeNext((await props.searchParams).next);
  const user = await getSession();
  if (user) redirect(user.mustChangePassword ? `/new-password?next=${encodeURIComponent(target)}` : target);
  const creating = await isCreating(props);
  const mode = signUpMode();
  const query = new URLSearchParams();
  if (!creating) query.set("view", "create");
  if (target !== "/") query.set("next", target);
  const other = query.size ? `/sign-in?${query}` : "/sign-in";
  return (
    <PlainShell>
      <div className="mx-auto w-full max-w-sm px-5 py-12 sm:py-20">
        <h1 className="text-28">{creating ? "Create an account" : "Sign in"}</h1>
        {!creating ? (
          <>
            <AccountForm key="sign-in" next={target} />
            <p className="text-muted mt-4">
              Forgot your password? Ask a Grade A+ admin in person. They&apos;ll give you a temporary one.
            </p>
          </>
        ) : mode === "closed" ? (
          <p className="mt-4">Sign-up isn&apos;t open yet. Check back soon.</p>
        ) : (
          <AccountForm key="create" next={target} create={mode} />
        )}
        <div className="mt-8 border-t pt-6">
          <p className="font-semibold">{creating ? "Already have an account?" : "New to Grade A+?"}</p>
          <Link href={other} className="btn mt-3 w-full">
            {creating ? "Sign in" : "Create an account"}
          </Link>
        </div>
      </div>
    </PlainShell>
  );
}
