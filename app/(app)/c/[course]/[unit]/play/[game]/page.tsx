import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Game } from "@/components/play/game";
import { requireUser } from "@/lib/auth";
import { getUnit, unitIdOf } from "@/lib/content";
import { GAMES, isGame } from "@/lib/play/games";
import { supported } from "@/lib/play/round";
import { early, unitState } from "@/lib/state";

type Props = PageProps<"/c/[course]/[unit]/play/[game]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit, game } = await params;
  const found = await getUnit(course, unit);
  if (!found || !isGame(game)) return { title: "Play" };
  return { title: `${GAMES[game].title} · Unit ${found.unit.number} · ${found.course.shortTitle}` };
}

export default async function GamePage({ params }: Props) {
  const { course, unit, game } = await params;
  await early(() => unitState(unitIdOf(course, unit)));
  const user = await requireUser();
  const found = await getUnit(course, unit, user.isAdmin);
  if (!found || !isGame(game) || !supported(found.unit).includes(game)) notFound();
  const { best } = await unitState(found.unit.id);
  return (
    <div className="page">
      <Game
        key={game}
        unit={found.unit.id}
        game={game}
        best={best[game]}
        back={`/c/${course}/${unit}/play`}
      />
    </div>
  );
}
