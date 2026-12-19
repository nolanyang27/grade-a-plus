import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Practice" };

export default async function Practice() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-20">Practice</h1>
      <div className="mt-6">
        <Empty>No practice for this unit yet.</Empty>
      </div>
    </div>
  );
}
