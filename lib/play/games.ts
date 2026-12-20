// Safe for the browser: names, rules, and the shapes a round and its result are sent in. No answers.
import type { Rich } from "@/lib/content/types";

export const GAME_IDS = ["match", "recall", "order", "sort"] as const;
export type GameId = (typeof GAME_IDS)[number];
export const isGame = (id: unknown): id is GameId => GAME_IDS.includes(id as GameId);

export const GAMES: Record<GameId, { title: string; rule: string; scoring?: string; seconds: number }> = {
  match: {
    title: "Match",
    rule: "Pair 6 terms with their definitions. Faster with fewer misses scores higher.",
    seconds: 180,
  },
  recall: {
    title: "Speed recall",
    rule: "Read a definition, pick the term. 60 seconds. Streaks score extra and misses cost points.",
    seconds: 60,
  },
  order: {
    title: "Order it",
    rule: "Put 6 things in the order they happen, then see the real order.",
    scoring:
      "10 points for each one that's in order with the others, and 40 more if all 6 are. One out of place only costs you that one.",
    seconds: 600,
  },
  sort: {
    title: "Sort it",
    rule: "Put 10 things in the category they belong to. Wrong ones cost points.",
    seconds: 600,
  },
};

export type RoundView =
  | { game: "match"; terms: string[]; definitions: Rich[] }
  | { game: "recall"; questions: { definition: Rich; options: string[] }[] }
  | { game: "order"; title: string; items: string[] }
  | { game: "sort"; title: string; buckets: string[]; items: string[] };
export type ViewOf<G extends GameId> = Extract<RoundView, { game: G }>;

export type Result = {
  score: number;
  /** What the score is worth before the daily caps. */
  worth: number;
  /** What was actually added. */
  xp: number;
  /** Which cap held the XP back: 100 a round, 300 a day for this game, or 1,500 a day for everything. */
  limit: "round" | "game" | "day" | null;
  best: number;
  previousBest: number | null;
  correct: number;
  total: number;
  misses: number;
  /** Empty for Order it, where `order` shows it instead. */
  missed: { text: Rich; answer: string }[];
  /** Flashcards for what was missed. */
  cards: string[];
  /** Order it only: the real order, and where the student put each one that was out of order. */
  order?: { text: string; date?: string; placed?: number }[];
};
