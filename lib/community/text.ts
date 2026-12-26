import {
  collapseDuplicatesTransformer,
  englishRecommendedWhitelistMatcherTransformers,
  RegExpMatcher,
  resolveConfusablesTransformer,
  toAsciiLowerCaseTransformer,
} from "obscenity";
import { fold, normalize, unleet } from "./fold";
import { isCruel, needsSupport } from "./harm";
import { BROKEN, dataset, NOT_IN_NAMES, PATTERNS } from "./words";

export { normalize };

const double = (letters: string) => new Map([...letters].map((c) => [c, 2]));
const matcher = new RegExpMatcher({
  ...dataset.build(),
  blacklistMatcherTransformers: [
    resolveConfusablesTransformer(),
    toAsciiLowerCaseTransformer(),
    collapseDuplicatesTransformer({ defaultThreshold: 1, customThresholds: double("beolsg") }),
  ],
  whitelistMatcherTransformers: englishRecommendedWhitelistMatcherTransformers,
});

function hasBrokenWord(text: string): boolean {
  const parts = text
    .replace(/'/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return parts.some((first, i) => {
    let word = first;
    for (let j = i + 1; j < parts.length && word.length < 12; j++) {
      word += parts[j];
      if (BROKEN.has(word) || BROKEN.has(word.replace(/(.)\1+/g, "$1"))) return true;
    }
    return false;
  });
}

const readings = (text: string) => {
  const plain = fold(text).toLowerCase();
  return [...new Set([plain, unleet(plain, "i"), unleet(plain, "l")])];
};

/** For comments. Words like "sex" and "rape" pass in a sentence about class, but not as a remark about a person. */
export const isAbusive = (text: string) =>
  readings(text).some(
    (t) => matcher.hasMatch(t) || hasBrokenWord(t) || PATTERNS.some((re) => re.test(t.replace(/'/g, ""))),
  );
/** For nicknames and group names, where those words are never needed. */
export const isProfane = (text: string) =>
  isAbusive(text) ||
  isCruel(text) ||
  needsSupport(text) ||
  readings(text).some((t) => NOT_IN_NAMES.test(t.replace(/'/g, "")));

const STRONG = "com|org|net|edu|gov";
const TLD = `${STRONG}|mil|io|co|gg|tv|dev|xyz|biz|uk|ca|ly|ai|gle|ru|cn|de|fr|jp|eu|nz|fm|im|vc|cc|gl|tk|ws|lol|vip|wtf|zip`;
// Also ordinary words, so they count only right after the dot and in lowercase. "Rome fell. Me too" is fine.
const WORD_TLD =
  "me|us|app|info|link|site|online|store|live|club|page|chat|social|world|games|space|tech|blog|news|cloud|website|wiki|video";
const PLATFORM = "insta(?:gram)?|ig|snap(?:chat)?|tik ?tok|telegram|whats ?app|kik|messenger|facetime";
const CONTACT = [
  // Links
  /\b(?:h(?:tt|xx)ps?|ftp)\s*:\s*[/\\]/i,
  /\bw\s*w\s*w\s*[.,]/i,
  new RegExp(
    String.raw`(?:(?<![\p{L}\p{N}_-])(?=[\p{N}_-]*\p{L})[\p{L}\p{N}_-]+\.(?:${TLD})|[\p{N}]\.(?:${STRONG}))(?![\p{L}\p{N}])`,
    "iu",
  ),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}_-])(?!vs?\.)(?=[\p{N}_-]*\p{L})[\p{L}\p{N}_-]+\.(?:${WORD_TLD})(?![\p{L}\p{N}])`,
    "u",
  ),
  // "joe.ME". Not "US", because "the war.US troops" is a missing space.
  new RegExp(
    String.raw`(?<![\p{L}\p{N}_-])(?=[\p{N}_-]*\p{L})[\p{L}\p{N}_-]+\.(?:${WORD_TLD.replace("|us", "").toUpperCase()})(?![\p{L}\p{N}])`,
    "u",
  ),
  /\b(?:youtu\.be|linktr\.ee|bit\.do|is\.gd|v\.gd|rb\.gy|spoti\.fi|amzn\.to|shorturl\.at|goo\.su|solo\.to)\b/i,
  new RegExp(String.raw`[\p{L}\p{N}]\s+\.\s*(?:${TLD}|me)(?![\p{L}\p{N}])`, "iu"),
  /[\p{L}\p{N}]\.\s+(?:com|org|edu)(?![\p{L}\p{N}])/u,
  /\p{L},com\b/iu,
  new RegExp(String.raw`[\p{L}\p{N}]\s*[([{<]\s*(?:d[o0]t|\.)\s*[)\]}>]\s*\p{L}{2,}`, "iu"),
  new RegExp(
    String.raw`(?<![\p{L}\p{N}_-])(?!(?:the|a|an|this|that|of)\s)[\p{L}\p{N}_-]+\s+d[o0]t\s+(?:${TLD}|me|app|site)(?![\p{L}\p{N}])(?!\s+(?:bubble|boom|bust|crash|era|compan|start|stock|collapse|recession))`,
    "iu",
  ),
  /[\p{L}\p{N}]{2}\.(?!(?:mol|kg|cm|mm|km|ml|min|sec|hr|and|or)\/)\p{L}{2,6}\/[\p{L}\p{N}]/iu,
  /\bdiscord(?:app)?\s*[./]?\s*gg\b/i,
  // Email
  /[\p{L}\p{N}_.+-]@(?!(?:s?at?p|[sr]tp|ph)\b)[\p{N}_-]*\p{L}/iu,
  /[([{<]\s*at\s*[)\]}>]\s*[\p{L}\p{N}]/iu,
  /(?:@|\bat)\s+(?:g ?mail|hotmail|yahoo|icloud|aol|proton ?mail)\b/i,
  // Handles
  /(?<![\p{L}\p{N}])@(?!(?:s?at?p|[sr]tp|ph)\b)(?:[\p{L}_][\p{L}\p{N}_.]+|\p{N}+[\p{L}_]{2})/iu,
  /@\s+(?=[\p{L}\p{N}_.]{4})\p{L}+[._]?[\d_]/u,
  /\p{L}[\p{L}\p{N}_.]{1,31}#\d{4}(?!\d)/u,
  new RegExp(String.raw`\b(?:my|ur|your)\s+(?:${PLATFORM}|discord)\b`, "i"),
  new RegExp(
    String.raw`\b(?:add|follow|dm|pm|message|text|find|hit|hmu)(?:\s+me)?(?:\s+up)?\s+(?:on|at)\s+(?:${PLATFORM}|discord)\b`,
    "i",
  ),
  new RegExp(String.raw`\b(?:${PLATFORM})\s*[:=]\s*\S`, "i"),
  // "snap joe.smith", "discord joe_99", "gmail joe99". A handle has a dot, underscore, or number in it.
  new RegExp(
    String.raw`\b(?:${PLATFORM}|discord|g ?mail|hotmail|yahoo|icloud|outlook|e?mail)\b(?:\s+(?:is|name|user|username|id|handle))*\s*[:=-]?\s*(?:[a-z]+_\w|[a-z]{3,}\w*\.[a-z]{2,}|[a-z][a-z.]{2,}\d)`,
    "i",
  ),
  // Phone numbers. US area codes and exchanges start with 2 to 9, which leaves most data and dates alone.
  /(?<!\d|\d\.)(?:\+?1(?:\.(?=\d{3}[.-])|[\s/_|·•∙⋅-]*))?\(?[2-9]\d{2}\)?[\s./_|·•∙⋅-]*[2-9]\d{2}[\s./_|·•∙⋅-]*\d{4}(?!\d)/,
  // With commas. A longer list is data.
  /(?<!\d|\d\.|\d, ?)(?:1, ?)?[2-9]\d{2}, ?[2-9]\d{2}, ?\d{4}(?!\d|,? (?:and )?\d|,\d)/,
  /\+\d{1,3}(?:[\s().-]+\d{2,4}){3,}(?!\d)|\+\d{9,}/,
  /\b(?:call|text|txt)(?:\s+me)?(?:\s+(?:at|on))?\s*:?\s*\d{3}[\s.,|·•-]?\d{4}(?!\d)/i,
  /\bmy\s+(?:phone\s+|cell\s+)?(?:number|cell|phone|digits)(?:\s+is|\s*:)?\s*\d{3}[\s.,|·•-]?\d{4}(?!\d)/i,
];

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** Ten digits written one at a time, in numerals or words. A sorted list is data, not a phone number. */
function hasSpacedPhone(text: string): boolean {
  const digits = text.replace(/\b(?:oh|zero|one|two|three|four|five|six|seven|eight|nine)\b/gi, (w) =>
    String(Math.max(0, NUMBER_WORDS.indexOf(w.toLowerCase()))),
  );
  return (digits.match(/(?<![\d.]|\d[\s,._-]+)(?:\d[\s._|·•-]+){9,10}\d(?![\d.])/g) ?? []).some((run) => {
    const d = run.replace(/\D/g, "");
    return /^1?[2-9]\d\d[2-9]\d{6}$/.test(d) && d !== [...d].sort().join("");
  });
}

export function hasContactInfo(text: string): boolean {
  const plain = fold(text);
  const digits = plain.replace(/(?<=\d)o(?=[\d\s.-])/gi, "0").replace(/(?<=[\d\s.-])[lI|](?=\d)/g, "1");
  return (
    CONTACT.some((re) => re.test(plain) || re.test(digits)) || hasSpacedPhone(plain) || hasSpacedPhone(digits)
  );
}

/** "Adm1n", "A d m i n", "Gr4de A Team", and "B3llcurve" all read as the real thing. */
const looksOfficial = (name: string) =>
  readings(name).some((t) => {
    const letters = t.replace(/[^a-z]/g, "");
    return (
      /(?<!b)adm[il]n|moderator/.test(t) || /^(?:the)?adm[il]n|gradeateam|bellcurve|moderator/.test(letters)
    );
  });

export const NICKNAME = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$/;
/** Returns what's wrong with a nickname, or null. */
export function nicknameProblem(raw: string): string | null {
  const name = normalize(raw);
  if (name.length < 2 || name.length > 24) return "Nicknames are 2 to 24 characters.";
  if (!NICKNAME.test(name)) return "Use letters, numbers, spaces, periods, dashes, or underscores.";
  if (hasContactInfo(name)) return "Nicknames can't include links or contact info.";
  if (isProfane(name)) return "Pick a different nickname.";
  if (looksOfficial(name)) return "That name is reserved.";
  return null;
}
