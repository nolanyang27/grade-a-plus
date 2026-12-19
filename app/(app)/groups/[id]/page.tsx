import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoardTable } from "@/components/groups/board-table";
import { InviteCode, LeaveOrDelete, Members } from "@/components/groups/group-controls";
import { Empty } from "@/components/ui/empty";
import { getUser, requireUser } from "@/lib/auth";
import { duration } from "@/lib/format";
import { getBoard, getGroup } from "@/lib/groups";

type Props = PageProps<"/groups/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [user, { id }] = await Promise.all([getUser(), params]);
  return { title: (user && (await getGroup(user.id, id))?.name) ?? "Group" };
}

export default async function GroupPage({ params }: Props) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const group = await getGroup(user.id, id);
  if (!group) notFound();
  const rows = await getBoard(user.id, { period: "week", group: group.id });
  return (
    <div className="page">
      <Link href="/groups" className="text-muted hover:text-text -mt-3 inline-flex min-h-11 items-center">
        All groups
      </Link>
      <h1 className="text-28 wrap-anywhere">{group.name}</h1>
      <p className="text-muted mt-2">
        Together this week: <span className="num text-text">{group.weekXp.toLocaleString("en-US")}</span> XP
        and <span className="num text-text">{duration(group.weekSeconds)}</span> studied
      </p>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_320px] lg:gap-16">
        <section className="min-w-0">
          <h2 className="text-17 mb-2">This week</h2>
          {rows.length === 0 ? (
            <Empty>No one here has earned XP this week yet.</Empty>
          ) : (
            <BoardTable rows={rows} caption={`${group.name}, this week`} me={user} />
          )}
          <p className="text-13 text-muted mt-4">
            Week resets Monday at midnight Pacific. Students who hide themselves in{" "}
            <Link href="/settings#profile" className="link">
              Settings
            </Link>{" "}
            aren&apos;t ranked or counted in the totals.
          </p>
        </section>
        <div className="min-w-0 space-y-10">
          <section>
            <h2 className="text-17">Invite code</h2>
            <InviteCode code={group.code} />
            <p className="text-13 text-muted mt-1.5">
              Show it to someone in person. Anyone with it can join.
            </p>
          </section>
          <Members group={group.id} members={group.members} canRemove={group.isOwner} />
          <LeaveOrDelete group={group.id} isOwner={group.isOwner} alone={group.members.length === 1} />
        </div>
      </div>
    </div>
  );
}
