import "server-only";
import { randomInt } from "node:crypto";

const LOOKALIKE: Record<string, string> = {
  o: "[o0]",
  i: "[i1]",
  l: "[l1]",
  e: "[e3]",
  a: "[a4]",
  s: "[s5]",
  t: "[t7]",
};
// What most leaked-password lists start with, plus what a Bellarmine student would try first. A number or a symbol on
// the end doesn't help, and neither does 0 for o, so those are undone before looking.
const COMMON =
  "password passwort passcode letmein iloveyou welcome monkey dragon sunshine princess superman batman spiderman pokemon minecraft fortnite roblox starwars football baseball basketball soccer lacrosse volleyball swimming hockey charlie michael jordan jennifer jessica ashley daniel andrew joshua matthew master shadow trustno hunter ginger pepper cookie cheese chocolate banana summer winter spring autumn january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday whatever computer internet google facebook instagram snapchat tiktok youtube iphone samsung liverpool chelsea arsenal manchester barcelona warriors lakers giants niners fortyniners sharks california sanjose america freedom jesus christ blessed forever secret hello admin administrator login access changeme default student teacher school highschool college university freshman sophomore junior senior class bellarmine bellarminecollegeprep bellarmineprep gobells ringthebell bells bcp gradeaplus gradea studyguide qwerty qwertz azerty asdfgh zxcvbn 1q2w3e4r5t6y 1q2w3e4r5t 1q2w3e4r 1q2w3e 1qaz2wsx3edc 1qaz2wsx 1qaz q1w2e3r4t5y6 q1w2e3r4t5 q1w2e3r4 zaq12wsx zaq1 abc123 love"
    .split(" ")
    .sort((a, b) => b.length - a.length)
    .map(
      (word) =>
        new RegExp(
          word.replace(/[oileast]/g, (letter) => LOOKALIKE[letter]!),
          "g",
        ),
    );
const RUNS = ["01234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", "abcdefghijklmnopqrstuvwxyz"].flatMap(
  (row) => [row, [...row].reverse().join("")],
);
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/@/g, "a")
    .replace(/\$/g, "s")
    .replace(/!/g, "i")
    .replace(/[^\p{L}\p{N}]/gu, "");

/** What's left after taking out common words, rows of keys, years, and repeats. A guesser gets those for free. */
function surprise(password: string): number {
  let rest = plain(password);
  for (const word of COMMON) rest = rest.replace(word, " ");
  rest = rest.replace(/(19|20)\d\d/g, " ");
  for (const row of RUNS)
    for (let size = row.length; size >= 3; size--)
      for (let at = 0; at + size <= row.length; at++) rest = rest.replaceAll(row.slice(at, at + size), " ");
  return new Set(rest.replace(/ /g, "")).size;
}

/** The parts of "maya.rivera27@bcp.org" that a classmate knows. */
const namesIn = (email: string) => {
  const name = email.split("@")[0]!.toLowerCase();
  return [plain(name), ...name.split(/[^a-z]+/)].filter((part) => part.length >= 4);
};

/** The same letters typed on two kinds of device can be stored differently. This makes them one password. */
export const cleanPassword = (value: unknown) => (typeof value === "string" ? value.normalize("NFKC") : "");

/**
 * bcrypt reads only the first 72 bytes and ignores the rest without saying so, so a longer password would be weaker than
 * it looks. Supabase refuses those, and so do we, with a reason.
 */
export const MAX_BYTES = 72;

/** Why this password can't be used, or null. */
export function passwordProblem(password: string, email: string): string | null {
  if ([...password].length < 10) return "Use at least 10 characters.";
  if (Buffer.byteLength(password) > MAX_BYTES)
    return "That's too long. Use 72 characters or fewer. Accents and emoji count as more than one.";
  if (namesIn(email).some((part) => plain(password).includes(part)))
    return "Leave your name out of your password. Classmates would try it first.";
  if (surprise(password) < 4)
    return "That password is too easy to guess. Try three or four words that don't go together.";
  return null;
}

const CLEAR = "abcdefghjkmnpqrstuvwxyz23456789"; // No 0, 1, i, l, or o, because an admin may read it out loud.
/** Three groups of four, such as "k7wd-x2hq-9pmf". Too many to guess: 31 to the 12th power. */
export const temporaryPassword = () =>
  Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => CLEAR[randomInt(CLEAR.length)]).join(""),
  ).join("-");
