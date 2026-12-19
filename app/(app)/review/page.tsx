import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Review" };

export default async function Review() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-28">Review</h1>
      <div className="mt-8">
        <Empty>Nothing to review yet. Questions you miss will show up here.</Empty>
      </div>
    </div>
  );
}
