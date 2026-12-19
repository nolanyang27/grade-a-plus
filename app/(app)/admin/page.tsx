import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Admin" };

export default async function Admin() {
  await requireAdmin();
  return (
    <div className="page">
      <h1 className="text-28">Queue</h1>
      <div className="mt-8">
        <Empty>Nothing to review.</Empty>
      </div>
    </div>
  );
}
