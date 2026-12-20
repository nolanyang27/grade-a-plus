"use client";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { rateFlashcard } from "@/app/actions/flashcards";
import { RichText } from "@/components/learn/prose";
import { StudyTimer } from "@/components/learn/study-timer";
import { Empty } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import type { Rich } from "@/lib/content/types";
import { plural } from "@/lib/format";
import type { StudyCard } from "@/lib/practice/deck";
import { isControl, isTyping, send } from "./send";
import { SignInLink } from "./sign-in-link";
import { StarButton, useStars } from "./star";

const GRADES = ["Again", "Hard", "Good", "Easy"];

type Props = {
  title: string;
  cards: StudyCard[];
  /** What to say when there are no cards. */
  empty: string;
  /** Set for one unit's deck. Without it, the deck is whatever is due across courses. */
  topics?: { id: string; label: string }[];
  sitting: number;
  secondsPerCard: number;
  back: { href: string; label: string };
  countTime: boolean;
};

export function Flashcards({ title, cards, empty, topics, sitting, secondsPerCard, back, countTime }: Props) {
  const [topic, setTopic] = useState("");
  const [mustKnow, setMustKnow] = useState(false);
  // With nothing due or new, the deck holds only stars.
  const [starred, setStarred] = useState(cards.length > 0 && cards.every((c) => c.later));
  const [definitionFirst, setDefinitionFirst] = useState(false);
  const [queue, setQueue] = useState<StudyCard[] | null>(null);

  if (queue)
    return (
      <Session
        title={title}
        cards={queue}
        definitionFirst={definitionFirst}
        back={back}
        countTime={countTime}
      />
    );

  // Checked after the session, so rating the last due card doesn't replace its summary with this.
  if (!cards.length)
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        <Empty
          action={
            <Link href={back.href} className="btn">
              {back.label}
            </Link>
          }
        >
          {empty}
        </Empty>
      </>
    );

  const matching = cards.filter(
    (c) => (!topic || c.topicId === topic) && (!mustKnow || c.mustKnow) && (starred ? c.starred : !c.later),
  );
  const chosen = matching.slice(0, sitting);
  const due = chosen.filter((c) => c.reps > 0).length;
  return (
    <div className="rounded-card mx-auto max-w-lg border p-6">
      <h1 className="text-20">{title}</h1>
      <p aria-live="polite" className="mt-2">
        {chosen.length
          ? `${plural(chosen.length, "card")}, about ${plural(Math.max(1, Math.round((chosen.length * secondsPerCard) / 60)), "minute")}`
          : "No cards match."}
      </p>
      <p className="text-muted mt-2">
        {topics && !starred && chosen.length > 0 && `${due} due and ${chosen.length - due} new. `}
        Cards don&apos;t change your topic levels. Ten or more counts toward your streak.
      </p>
      {topics && (
        <>
          <label className="mt-5 block">
            <span className="mb-1.5 block font-semibold">Topic</span>
            <select value={topic} onChange={(e) => setTopic(e.target.value)} className="field">
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-2 flex flex-wrap gap-x-6">
            {(
              [
                ["Must-know only", mustKnow, setMustKnow],
                ["Starred", starred, setStarred],
              ] as const
            ).map(([label, on, set]) => (
              <label key={label} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => set(e.target.checked)}
                  className="accent-accent size-5"
                />
                {label}
              </label>
            ))}
          </div>
        </>
      )}
      <fieldset className="mt-3">
        <legend className="font-semibold">Show first</legend>
        <div className="flex flex-wrap gap-x-6">
          {["Term", "Definition"].map((side, i) => (
            <label key={side} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="side"
                checked={definitionFirst === (i === 1)}
                onChange={() => setDefinitionFirst(i === 1)}
                className="accent-accent size-5"
              />
              {side}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!chosen.length}
          className="btn btn-primary min-w-28"
          onClick={() => setQueue(chosen)}
        >
          Start
        </button>
        <Link href={back.href} className="btn btn-quiet">
          Back
        </Link>
      </div>
    </div>
  );
}

function Session({
  title,
  cards,
  definitionFirst,
  back,
  countTime,
}: {
  title: string;
  cards: StudyCard[];
  definitionFirst: boolean;
  back: Props["back"];
  countTime: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [saving, setSaving] = useState(0);
  const [saved, setSaved] = useState(0);
  const [unsaved, setUnsaved] = useState(0);
  const [signedOut, setSignedOut] = useState(false);
  const toast = useToast();
  const stars = useStars(
    "card",
    cards.filter((c) => c.starred).map((c) => c.id),
    () => setSignedOut(true),
  );
  const face = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const card = signedOut ? undefined : cards[index];

  useEffect(() => {
    if (card) face.current?.focus({ preventScroll: true });
    else done.current?.focus();
  }, [card]);

  // Moves on right away and saves behind the scenes. `send` retries a lost connection. A card that still doesn't save
  // keeps its old due date, so it comes up again next time instead of looping here.
  const rate = (grade: number) => {
    if (!card || !flipped) return;
    setFlipped(false);
    setIndex(index + 1);
    setSaving((n) => n + 1);
    void send(() => rateFlashcard({ card: card.id, grade, reps: card.reps })).then((result) => {
      setSaving((n) => n - 1);
      if (!("error" in result)) return setSaved((n) => n + 1);
      if ("signedOut" in result) return setSignedOut(true);
      toast(result.error);
      if (!("gone" in result)) setUnsaved((n) => n + 1);
    });
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!card || e.repeat || isTyping(e)) return;
    if (/^[1-4]$/.test(e.key) && flipped) rate(Number(e.key));
    else if (e.key === " " && (!isControl(e) || e.target === face.current)) setFlipped(!flipped);
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    addEventListener("keydown", listen);
    return () => removeEventListener("keydown", listen);
  }, []);

  if (signedOut)
    return (
      <div className="mx-auto max-w-lg py-8 text-center">
        <h1 ref={done} tabIndex={-1} className="text-28 outline-none">
          You&apos;re signed out
        </h1>
        <p role="status" className="text-muted mt-2 mb-6">
          {saved ? `${plural(saved, "card")} saved. ` : ""}Sign in to study the rest.
        </p>
        <SignInLink />
      </div>
    );
  if (!card)
    return (
      <div className="mx-auto max-w-lg py-8 text-center">
        <h1 ref={done} tabIndex={-1} className="text-28 outline-none">
          {plural(saved + saving, "card")} scheduled for later
        </h1>
        <p role="status" className="text-muted mt-2">
          {saving
            ? "Saving"
            : unsaved
              ? `${plural(unsaved, "card")} didn't save, so you'll see ${unsaved === 1 ? "it" : "them"} again next time.`
              : ""}
        </p>
        <Link href={back.href} className="btn btn-primary mt-6">
          {back.label}
        </Link>
      </div>
    );

  // Extra cards are questions, so they only make sense front first.
  const swap = definitionFirst && card.isTerm;
  const [front, reverse] = swap ? [card.back, card.front] : [card.front, card.back];
  return (
    <section aria-label={title} className="mx-auto max-w-4xl">
      {countTime && <StudyTimer unit={card.unit} />}
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-15 text-muted font-normal">{title}</h1>
        <p className="text-muted">
          <span className="num text-text">{index + 1}</span> of{" "}
          <span className="num text-text">{cards.length}</span>
        </p>
      </div>
      <div className="mt-2">
        <Progress value={(index / cards.length) * 100} label="Cards done" />
      </div>
      <div className="relative mt-6">
        {/* Keyed by card, so the next one starts face up instead of turning back and showing its answer. */}
        <button
          key={`${card.id}-${index}`}
          ref={face}
          type="button"
          onClick={() => setFlipped(!flipped)}
          className="enter rounded-card block w-full perspective-distant"
        >
          <span className="flip grid" data-flipped={flipped}>
            <Face hidden={flipped} value={front} />
            <Face hidden={!flipped} value={reverse} />
          </span>
        </button>
        {/* Beside the card, not in it, so it stays put when the card flips. */}
        <StarButton
          on={stars.has(card.id)}
          onClick={() => stars.toggle(card.id)}
          className="absolute top-2 right-2"
        />
      </div>
      <div aria-live="polite" className="sr-only">
        {flipped && <RichText value={reverse} />}
      </div>
      <div className="mt-4 min-h-16">
        {flipped ? (
          <div role="group" aria-label="How well did you know it?" className="grid grid-cols-4 gap-2">
            {GRADES.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => rate(i + 1)}
                className="btn min-h-16 flex-col !gap-0 px-1"
              >
                {label}
                <span className="num text-13 text-muted font-normal">{card.next[i]}</span>
              </button>
            ))}
          </div>
        ) : (
          <button type="button" onClick={() => setFlipped(true)} className="btn min-h-16 w-full">
            Show the other side
          </button>
        )}
      </div>
      <p className="text-13 text-muted mt-4 hidden md:block">Space flips the card. Keys 1 to 4 rate it.</p>
      <p className="text-13 text-muted mt-2">From topic {card.topic}</p>
    </section>
  );
}

const Face = ({ value, hidden }: { value: Rich; hidden: boolean }) => (
  <span
    aria-hidden={hidden}
    className="rounded-card bg-bg text-20 col-start-1 row-start-1 grid min-h-72 place-items-center border p-8 text-center sm:min-h-[26rem]"
  >
    <span>
      <RichText value={value} />
    </span>
  </span>
);
