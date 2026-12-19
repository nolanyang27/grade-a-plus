import type { Metadata } from "next";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Groups" };

export default async function Groups() {
  await requireUser();
  return (
    <div className="page">
      <h1 className="text-28">Groups</h1>
      <div className="mt-8">
        <Empty>You&apos;re not in any groups yet.</Empty>
      </div>
    </div>
  );
}
