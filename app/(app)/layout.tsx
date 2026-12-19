import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Landing } from "@/components/home/landing";
import { PlainShell, Shell } from "@/components/shell/shell";
import { getSession, getUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  if (user) return <Shell user={user}>{children}</Shell>;
  if ((await headers()).get("x-path") === "/") {
    if (await getSession()) redirect("/new-password");
    return <Landing />;
  }
  return <PlainShell>{children}</PlainShell>;
}
