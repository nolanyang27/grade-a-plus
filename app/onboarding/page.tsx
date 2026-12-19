import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Onboarding } from "@/components/settings/onboarding";
import { Wordmark } from "@/components/shell/shell";
import { getUser } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import { pacificToday } from "@/lib/format";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Set up" };

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const [user, { next }] = await Promise.all([getUser(), searchParams]);
  if (!user) redirect("/sign-in"); // Also sends a temporary password on to /new-password.
  const target = safeNext(next);
  if (user.onboarded) redirect(target);
  const courses = (await getCourses()).map((c) => ({ id: c.id, title: c.title, level: c.level }));
  // "Student" is the database's stand-in when it has no name. Starting empty makes each student choose one.
  const nickname = user.nickname === "Student" ? "" : user.nickname;
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-10">
      <Wordmark />
      <Onboarding nickname={nickname} courses={courses} today={pacificToday()} next={target} />
    </main>
  );
}
