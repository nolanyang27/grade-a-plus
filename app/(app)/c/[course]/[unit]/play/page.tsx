import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Play" };

export default async function Play() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-20">Play</h1>
      <div className="mt-6">
        <Empty>No games for this unit yet.</Empty>
      </div>
    </div>
  );
}
