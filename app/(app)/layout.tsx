import { headers } from "next/headers";
import { Landing } from "@/components/home/landing";
import { PlainShell, Shell } from "@/components/shell/shell";
import { getUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  if (user) return <Shell user={user}>{children}</Shell>;
  if ((await headers()).get("x-path") === "/") return <Landing />;
  return <PlainShell>{children}</PlainShell>;
}
