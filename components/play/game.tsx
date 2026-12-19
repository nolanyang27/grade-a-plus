"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { finishGame, playMove, startGame } from "@/app/actions/play";
import { NOT_SAVED } from "@/lib/messages";
import { GAMES, type GameId, type Result, type RoundView } from "@/lib/play/games";
import { Dialog } from "@/components/ui/dialog";
import { Clock } from "./clock";
import { EndScreen } from "./end-screen";
import { MatchBoard } from "./match-board";
import { OrderBoard } from "./order-board";
import { OverScreen, type Over } from "./over-screen";
import { RecallBoard } from "./recall-board";
import { SortBoard } from "./sort-board";

type Phase =
  | { at: "start" }
  | { at: "play"; session: string; round: RoundView }
  | { at: "over"; why: Over }
  | { at: "end"; session: string; result: Result };

/** The server refuses moves under 300 ms apart, so a quick double tap waits its turn here instead. */
const MOVE_GAP = 350;
const unsent = () => ({ error: NOT_SAVED, over: undefined });

const STILL_HERE =
  "You're offline, so we can't check this yet. Your answers are still here. Try again once you're back, before time runs out.";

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
  const [played, setPlayed] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const lastReply = useRef(0);
  const left = useRef(false);
  const current = useRef<string>(null);
  const { title, rule, scoring, seconds } = GAMES[game];
  const live = game === "match" || game === "recall";

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") left.current = true;
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  function leave(to: Phase) {
    current.current = null;
    setError("");
    setQuitting(false);
    setPhase(to);
  }

  async function start() {
    setBusy(true);
    setError("");
    const reply = await startGame({ unit, game }).catch(unsent);
    setBusy(false);
    if ("error" in reply) return setError(reply.error);
    lastReply.current = performance.now();
    left.current = false;
    current.current = reply.session;
    setAnswer(firstAnswer(reply.round));
    setStuck(false);
    setPlayed(false);
    setPhase({ at: "play", ...reply });
  }

  async function finish(given: number[]) {
    if (phase.at !== "play" || busy) return;
    const { session } = phase;
    setBusy(true);
    setError("");
    const reply = await finishGame({ session, answer: given }).catch(unsent);
    setBusy(false);
    if (current.current !== session) return;
    if (!("error" in reply)) return leave({ at: "end", session, result: reply.result });
    if (ended(reply)) return;
    setStuck(true);
    setError(navigator.onLine ? reply.error : STILL_HERE);
  }

  /** Order it and Sort it send one answer at the end, so they can wait for a connection. The other two can't. */
  function ended(reply: { over?: true }) {
    if (reply.over) leave({ at: "over", why: left.current ? "away" : "late" });
    else if (live && !navigator.onLine) leave({ at: "over", why: "offline" });
    else return false;
    return true;
  }

  async function play(session: string, a: number, b: number) {
    const wait = lastReply.current + MOVE_GAP - performance.now();
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    const reply = await playMove({ session, a, b }).catch(unsent);
    if (current.current !== session) return null;
    lastReply.current = performance.now();
    if ("error" in reply) {
      if (!ended(reply)) setError(reply.error);
      return null;
    }
    setError("");
    setPlayed(true);
    return reply;
  }

  if (phase.at === "end")
    return <EndScreen game={game} {...phase} back={back} busy={busy} error={error} again={start} />;

  if (phase.at === "over")
    return <OverScreen why={phase.why} back={back} busy={busy} error={error} again={start} />;

  if (phase.at === "start")
    return (
      <div className="max-w-xl">
        <h1 className="text-28">{title}</h1>
        <p className="text-17 mt-3">{rule}</p>
        {scoring && <p className="mt-2">{scoring}</p>}
        <p className="text-muted mt-2">
          {!live && `Take your time. You have ${seconds / 60} minutes. `}The clock keeps running if you leave
          the page or lock your screen.
        </p>
        <p className="text-muted mt-4">
          {best === undefined ? (
            "You haven't played this one yet."
          ) : (
            <>
              Your best: <span className="num text-text">{best}</span>
            </>
          )}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" onClick={start} disabled={busy}>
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
  const checked = { ...shared, play: (a: number, b: number) => play(session, a, b) };
  const placed = {
    ...shared,
    answer,
    setAnswer: (next: number[]) => {
      setAnswer(next);
      setPlayed(true);
    },
  };
  const quit = () => leave({ at: "start" });
  return (
    <section data-game aria-label={title} className="scroll-mt-(--below-header)">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h1 className="text-20">{title}</h1>
        {!stuck && (
          <Clock key={session} seconds={seconds} quiet={seconds > 180} onEnd={() => finish(answer)} />
        )}
      </div>
      <div key={session} className="mt-4">
        {round.game === "match" && <MatchBoard round={round} {...checked} />}
        {round.game === "recall" && <RecallBoard round={round} {...checked} />}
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
        <button
          type="button"
          className="btn btn-quiet -ml-3"
          onClick={() => (played ? setQuitting(true) : quit())}
        >
          Quit this round
        </button>
      </div>
      <Dialog open={quitting} onClose={() => setQuitting(false)} title="Quit this round?">
        <p>It won&apos;t count, and you can&apos;t come back to it. The clock is still running.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn" onClick={() => setQuitting(false)}>
            Keep playing
          </button>
          <button type="button" className="btn btn-danger" onClick={quit}>
            Quit
          </button>
        </div>
      </Dialog>
    </section>
  );
}
