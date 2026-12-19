import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Flashcards" };

export default async function Flashcards() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-20">Flashcards</h1>
      <div className="mt-6">
        <Empty>No flashcards for this unit yet.</Empty>
      </div>
    </div>
  );
}
