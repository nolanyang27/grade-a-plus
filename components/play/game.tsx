"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { finishGame, playMove, startGame } from "@/app/actions/play";
import { NOT_SAVED } from "@/lib/messages";
import { GAMES, type GameId, type Result, type RoundView } from "@/lib/play/games";
import { Clock } from "./clock";
import { EndScreen } from "./end-screen";
import { MatchBoard } from "./match-board";
import { OrderBoard } from "./order-board";
import { RecallBoard } from "./recall-board";
import { SortBoard } from "./sort-board";

type Phase =
  | { at: "start" }
  | { at: "play"; session: string; round: RoundView }
  | { at: "end"; session: string; result: Result };

/** The server refuses moves under 300 ms apart, so a quick double tap waits its turn here instead. */
const MOVE_GAP = 350;
const offline = () => ({ error: NOT_SAVED });

const firstAnswer = (round: RoundView) =>
  round.game === "order"
    ? round.items.map((_, i) => i)
    : round.game === "sort"
      ? round.items.map(() => -1)
      : [];

export function Game({
  unit,
  game,
  best,
  back,
}: {
  unit: string;
  game: GameId;
  best?: number;
  back: string;
}) {
  const [phase, setPhase] = useState<Phase>({ at: "start" });
  const [answer, setAnswer] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stuck, setStuck] = useState(false);
  const lastReply = useRef(0);
  const { title, rule, seconds } = GAMES[game];
  const record = phase.at === "end" ? phase.result.best : best;

  async function start() {
    setBusy(true);
    setError("");
    const reply = await startGame({ unit, game }).catch(offline);
    setBusy(false);
    if ("error" in reply) return setError(reply.error);
    lastReply.current = performance.now();
    setAnswer(firstAnswer(reply.round));
    setStuck(false);
    setPhase({ at: "play", ...reply });
  }

  async function finish(given: number[]) {
    if (phase.at !== "play" || busy) return;
    const { session } = phase;
    setBusy(true);
    setError("");
    const reply = await finishGame({ session, answer: given }).catch(offline);
    setBusy(false);
    if ("error" in reply) {
      setStuck(true);
      return setError(reply.error);
    }
    setPhase({ at: "end", session, result: reply.result });
  }

  async function play(session: string, a: number, b: number) {
    const wait = lastReply.current + MOVE_GAP - performance.now();
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    const reply = await playMove({ session, a, b }).catch(offline);
    lastReply.current = performance.now();
    if ("error" in reply) {
      setError(reply.error);
      return null;
    }
    setError("");
    return reply;
  }

  if (phase.at === "end")
    return <EndScreen game={game} {...phase} back={back} busy={busy} error={error} again={start} />;

  if (phase.at === "start")
    return (
      <div className="max-w-xl">
        <h1 className="text-28">{title}</h1>
        <p className="text-17 mt-3">{rule}</p>
        {seconds > 180 && (
          <p className="text-muted mt-1">Take your time. A round stays open for {seconds / 60} minutes.</p>
        )}
        <p className="text-muted mt-4">
          {record === undefined ? (
            "You haven't played this one yet."
          ) : (
            <>
              Your best: <span className="num text-text">{record}</span>
            </>
          )}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-primary"
            onClick={start}
            aria-disabled={busy}
            disabled={busy}
          >
            {busy ? "Starting" : "Start"}
          </button>
          <Link href={back} className="btn btn-quiet">
            All games
          </Link>
        </div>
        <p role="alert" className="mt-4">
          {error}
        </p>
      </div>
    );

  const { round, session } = phase;
  const shared = { busy: busy || stuck, finish: () => finish(answer) };
  const live = { ...shared, play: (a: number, b: number) => play(session, a, b) };
  const placed = { ...shared, answer, setAnswer };
  return (
    <section data-game aria-label={title} className="scroll-mt-16">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h1 className="text-20">{title}</h1>
        {!stuck && (
          <Clock key={session} seconds={seconds} quiet={seconds > 180} onEnd={() => finish(answer)} />
        )}
      </div>
      <div key={session} className="mt-4">
        {round.game === "match" && <MatchBoard round={round} {...live} />}
        {round.game === "recall" && <RecallBoard round={round} {...live} />}
        {round.game === "order" && <OrderBoard round={round} {...placed} />}
        {round.game === "sort" && <SortBoard round={round} {...placed} />}
      </div>
      <div className="mt-6 flex min-h-11 flex-wrap items-center gap-3">
        <p role="alert" className={error ? "" : "sr-only"}>
          {error}
        </p>
        {stuck && (
          <button type="button" className="btn btn-primary" onClick={() => finish(answer)} disabled={busy}>
            Try again
          </button>
        )}
        <button type="button" className="btn btn-quiet -ml-3" onClick={() => setPhase({ at: "start" })}>
          {stuck ? "Start another round" : "Quit this round"}
        </button>
      </div>
    </section>
  );
}
