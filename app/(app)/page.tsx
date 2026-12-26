import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Home } from "@/components/home/home";
import { getUser } from "@/lib/auth";
import { early, homeState } from "@/lib/state";

export async function generateMetadata(): Promise<Metadata> {
  return (await getUser()) ? { title: "Dashboard" } : { robots: { index: true, follow: true } };
}

export default async function HomePage() {
  await early(homeState);
  const user = await getUser();
  if (!user) return null; // The layout shows the landing page.
  if (!user.onboarded) redirect("/onboarding");
  return <Home user={user} />;
}
