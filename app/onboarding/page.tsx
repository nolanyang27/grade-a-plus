import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Onboarding } from "@/components/settings/onboarding";
import { Wordmark } from "@/components/shell/shell";
import { getUser } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import { pacificToday } from "@/lib/format";

export const metadata: Metadata = { title: "Set up" };

export default async function OnboardingPage() {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  if (user.onboarded) redirect("/");
  const courses = (await getCourses()).map((c) => ({ id: c.id, title: c.title, level: c.level }));
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-10">
      <Wordmark />
      <Onboarding nickname={user.nickname} courses={courses} today={pacificToday()} />
    </main>
  );
}
