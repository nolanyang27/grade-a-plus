import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty } from "@/components/ui/empty";
import { requireUser } from "@/lib/auth";
import { getUnit, unitIdOf } from "@/lib/content";
import { GAMES } from "@/lib/play/games";
import { supported } from "@/lib/play/round";
import { early, unitState } from "@/lib/state";

type Props = PageProps<"/c/[course]/[unit]/play">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return { title: found ? `Play · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Play" };
}

export default async function Play({ params }: Props) {
  const { course, unit } = await params;
  await early(() => unitState(unitIdOf(course, unit)));
  const user = await requireUser();
  const found = await getUnit(course, unit, user.isAdmin);
  if (!found) notFound();
  const games = supported(found.unit);
  const { best } = await unitState(found.unit.id);
  const base = `/c/${course}/${unit}`;
  return (
    <div className="page">
      <h1 className="text-20">Play</h1>
      {games.length ? (
        <ul className="mt-5 max-w-2xl divide-y border-y">
          {games.map((id) => (
            <li key={id}>
              <Link href={`${base}/play/${id}`} className="hover:bg-surface flex items-center gap-6 py-4">
                <span className="min-w-0 flex-1">
                  <span className="text-17 block font-semibold">{GAMES[id].title}</span>
                  <span className="text-muted mt-0.5 block">{GAMES[id].rule}</span>
                </span>
                <span className="text-muted shrink-0 text-right">
                  {best[id] === undefined ? (
                    "Not played"
                  ) : (
                    <>
                      Best <span className="num text-text">{best[id]}</span>
                    </>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-6">
          <Empty
            action={
              <Link href={`${base}/learn`} className="btn">
                Read the study guide
              </Link>
            }
          >
            No games for this unit yet.
          </Empty>
        </div>
      )}
    </div>
  );
}
