import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CreateGroup, JoinGroup } from "@/components/groups/group-forms";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import { myGroups } from "@/lib/groups";

export const metadata: Metadata = { title: "Groups" };

export default async function Groups() {
  const user = await requireUser();
  const groups = await myGroups(user.id);
  return (
    <div className="page max-w-2xl">
      <h1 className="text-28">Groups</h1>
      <p className="text-muted mt-2">A group has its own weekly leaderboard, up to 30 students.</p>
      <div className="mt-8">
        {groups.length === 0 ? (
          <Empty>You&apos;re not in any groups yet. Join one with a code, or make your own.</Empty>
        ) : (
          <ul className="divide-y border-y">
            {groups.map((g) => (
              <li key={g.id} className="hover:bg-surface relative flex items-center gap-4 py-4 pr-1">
                <div className="min-w-0 flex-1">
                  <h2 className="text-17 wrap-anywhere">
                    <Link href={`/groups/${g.id}`} className="after:absolute after:inset-0">
                      {g.name}
                    </Link>
                  </h2>
                  <p className="text-muted">
                    {plural(g.members, "member")}
                    {g.isOwner && ", you're the owner"}
                  </p>
                </div>
                <ChevronRight size={18} strokeWidth={1.5} aria-hidden className="text-muted shrink-0" />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-10 grid gap-10 sm:grid-cols-2">
        <JoinGroup />
        <CreateGroup />
      </div>
    </div>
  );
}
