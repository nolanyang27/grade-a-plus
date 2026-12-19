import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { getCourse } from "@/lib/content";

export const metadata: Metadata = { title: "Course challenge" };

export default async function Challenge({ params }: PageProps<"/c/[course]/challenge">) {
  const [user, { course }] = await Promise.all([requireUser(), params]);
  if (!(await getCourse(course, user.isAdmin))) notFound();
  return (
    <div className="page">
      <h1 className="text-28">Course challenge</h1>
      <div className="mt-8">
        <Empty>No challenge for this course yet.</Empty>
      </div>
    </div>
  );
}
