import { fold } from "@/lib/community/fold";
import { safeNext } from "@/lib/safe-next";
import { DAY_LIMIT, NOT_SAVED } from "./messages";

export const MAX_CLASS = 80;
export const MAX_CLASS_NOTE = 500;
export const MAX_MESSAGE = 1000;

export type ClassStatus = "open" | "planned" | "added" | "declined";
/** What a student sees next to a class they asked for. */
export const CLASS_STATUS: Record<ClassStatus, string> = {
  open: "Sent",
  planned: "Planned",
  added: "Added",
  declined: "Not planned",
};

/** The same class typed two ways gives one key. Only case, accents, spacing, and punctuation are ignored. */
export const classKey = (name: string) =>
  fold(name)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[.']/g, "")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();

/** A page on this site, by its path alone. Admins follow it as a link, so nothing else gets through. */
export const isPage = (path: string) =>
  path.length > 0 &&
  path.length <= 200 &&
  !/[?#]/.test(path) &&
  !/^\/api(\/|$)/.test(path) &&
  safeNext(path) === path;

/** One plain sentence for each code the database functions return. */
export const whyNotSent = (code: string, duplicate: string) =>
  ({
    duplicate,
    too_fast: "Wait 20 seconds, then send it again.",
    daily_limit: DAY_LIMIT,
    not_onboarded: "Finish setting up your account first.",
  })[code] ?? NOT_SAVED;
