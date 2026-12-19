import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Community" };

export default async function Community() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-20">Community</h1>
      <div className="mt-6">
        <Empty>No comments yet. Spot something off, or have a tip? Post it here.</Empty>
      </div>
    </div>
  );
}
