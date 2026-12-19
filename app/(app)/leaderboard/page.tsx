import type { Metadata } from "next";
import Link from "next/link";
import { BoardControls } from "@/components/groups/board-controls";
import { BoardTable } from "@/components/groups/board-table";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { readBoard } from "@/lib/board";
import { getCourses } from "@/lib/content";
import { getBoard, myGroups } from "@/lib/groups";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function Leaderboard({ searchParams }: PageProps<"/leaderboard">) {
  const user = await requireUser();
  const [params, allCourses, groups] = await Promise.all([
    searchParams,
    getCourses(user.isAdmin),
    myGroups(user.id),
  ]);
  const courses = allCourses.map((c) => ({ id: c.id, name: c.title }));
  const { board, missing } = readBoard(
    params,
    courses.map((c) => c.id),
    groups.map((g) => g.id),
  );
  const rows = await getBoard(user.id, board);
  const scope =
    courses.find((c) => c.id === board.course)?.name ??
    groups.find((g) => g.id === board.group)?.name ??
    "Everyone";
  const caption = `${scope}, ${board.period === "week" ? "this week" : "all time"}`;
  return (
    <div className="page max-w-2xl">
      <h1 className="text-28">Leaderboard</h1>
      <BoardControls board={board} courses={courses} groups={groups} />
      <p role="status" className="sr-only">
        {caption}
      </p>
      {missing && (
        <p className="text-muted mt-4">
          That course or group isn&apos;t available to you, so this shows everyone.
        </p>
      )}
      {!user.visible && (
        <p className="rounded-card mt-4 border p-4">
          You&apos;re hidden, so you don&apos;t appear here.{" "}
          <Link href="/settings#profile" className="link">
            Change this in Settings
          </Link>
        </p>
      )}
      <div className="mt-4">
        {rows.length === 0 ? (
          <Empty
            action={
              <Link href={board.course ? `/c/${board.course}` : "/courses"} className="btn">
                {courses.length ? "Start practicing" : "See courses"}
              </Link>
            }
          >
            {board.period === "week" ? "No one has earned XP this week yet." : "No one has earned XP yet."}
          </Empty>
        ) : (
          <BoardTable rows={rows} caption={caption} me={user} />
        )}
      </div>
      {board.period === "week" && (
        <p className="text-13 text-muted mt-4">Week resets Monday at midnight Pacific.</p>
      )}
    </div>
  );
}
