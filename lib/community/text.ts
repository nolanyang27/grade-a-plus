import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from "obscenity";

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

/** One form for lookalike letters and invisible characters, so filters see what a reader sees. */
export const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\p{Cf}\p{Co}\p{Cn}\u115f\u1160\u3164]/gu, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\p{Cc}/gu, (c) => (c === "\n" ? c : ""))
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Also checks the text with dots, dashes, and single-letter spacing removed ("s p a c e d"). */
export function isProfane(text: string): boolean {
  const clean = normalize(text);
  const joined = clean
    .replace(/(?<=\b\p{L})[ ._*-]+(?=\p{L}\b)/gu, "")
    .replace(/(?<=\p{L})[._*-]+(?=\p{L})/gu, "");
  return matcher.hasMatch(clean) || matcher.hasMatch(joined);
}

const TLD =
  "com|org|net|edu|gov|io|co|gg|me|tv|app|dev|xyz|info|biz|us|uk|ca|ly|link|site|online|store|ai|chat|live|club|page";
const CONTACT = [
  /(?:https?|ftp):/i,
  /\bwww\s*\./i,
  new RegExp(
    String.raw`[\p{L}\p{N}-]\s?(?:\.|\(dot\)|\[dot\])\s?(?:${TLD})(?![\p{L}\p{N}])(?!\.\p{L})`,
    "iu",
  ),
  new RegExp(String.raw`[\p{L}\p{N}-]\s+dot\s+(?:${TLD})(?![\p{L}\p{N}])`, "iu"),
  /\S+\s*(?:@|\(at\)|\[at\])\s*\S+\.\S+/i,
  /(?<![\p{L}\p{N}])@\s?[\p{L}\p{N}_.]{2,}/u,
  /(?<!\d)(?:\+?1[\s.-]*)?\(?\d{3}\)?[\s.-]+\d{3}[\s.-]*\d{4}(?!\d)/,
  /(?<![\d.])\d{10,11}(?!\d)/,
];
export const hasContactInfo = (text: string) => CONTACT.some((re) => re.test(normalize(text)));

export const NICKNAME = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$/;
/** Returns what's wrong with a nickname, or null. */
export function nicknameProblem(raw: string): string | null {
  const name = normalize(raw);
  if (name.length < 2 || name.length > 24) return "Nicknames are 2 to 24 characters.";
  if (!NICKNAME.test(name)) return "Use letters, numbers, spaces, periods, dashes, or underscores.";
  if (isProfane(name)) return "Pick a different nickname.";
  if (/grade\s*a\+?\s*team|\badmin\b|moderator/i.test(name)) return "That name is reserved.";
  return null;
}
