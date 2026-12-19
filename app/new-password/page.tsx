import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/account";
import { ChangePassword } from "@/components/settings/change-password";
import { PlainShell } from "@/components/shell/shell";
import { getSession } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Pick your own password" };

/** The only page that opens after signing in with a temporary password. */
export default async function NewPassword({ searchParams }: PageProps<"/new-password">) {
  const target = safeNext((await searchParams).next);
  const user = await getSession();
  if (!user) redirect("/sign-in");
  if (!user.mustChangePassword) redirect(target);
  return (
    <PlainShell>
      <div className="mx-auto w-full max-w-sm px-5 py-12 sm:py-20">
        <h1 className="text-28">Pick your own password</h1>
        <p className="text-muted mt-2">
          The admin who gave you a temporary password knows it, so pick one that only you know.
        </p>
        <ChangePassword next={target} />
        <form action={signOut}>
          <button className="btn btn-quiet text-muted mt-2 w-full">Sign out</button>
        </form>
      </div>
    </PlainShell>
  );
}
