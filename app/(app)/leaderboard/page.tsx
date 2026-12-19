import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function Leaderboard() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-28">Leaderboard</h1>
      <div className="mt-8">
        <Empty>No one has earned XP this week yet.</Empty>
      </div>
    </div>
  );
}
