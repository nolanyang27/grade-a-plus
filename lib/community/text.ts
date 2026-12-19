import {
  collapseDuplicatesTransformer,
  englishRecommendedWhitelistMatcherTransformers,
  RegExpMatcher,
  resolveConfusablesTransformer,
  toAsciiLowerCaseTransformer,
} from "obscenity";
import { BROKEN, dataset, EXTRA } from "./words";

/**
 * Cleans text for saving. Removes what a reader can't see and tidies spaces, but keeps "mc²" and "H₂O", because
 * flattening those would change what they say.
 */
export const normalize = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\p{Cf}\p{Co}\p{Cn}\u034f\u115f\u1160\u2800\u3164\uffa0]/gu, "")
    .replace(/(\p{Mn}{2})\p{Mn}+/gu, "$1")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\p{Cc}/gu, (c) => (c === "\n" ? c : ""))
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// Letters that look like plain ones and that Unicode doesn't already link to them.
const LOOKALIKE = new Map(
  Object.entries({
    a: "аɑαᴀΑА",
    b: "ЬьвʙВΒ",
    c: "сϲᴄСϹ©¢ⅽ",
    d: "ԁᴅđ",
    e: "еᴇєΕЕ€ε",
    f: "ƒꜰϝ",
    g: "ɡɢց",
    h: "һհʜнНΗħ",
    i: "іıɩɪιІΙӏⅰ",
    j: "јᴊЈ",
    k: "κкᴋКΚ",
    l: "ʟłⅼ£",
    m: "мᴍМΜ",
    n: "ոηɴпΝ",
    o: "оοօᴏσОΟøө",
    p: "рρᴘРΡ",
    q: "ԛ",
    r: "ʀгᴦ®",
    s: "ѕꜱЅ",
    t: "тτᴛТΤŧ",
    u: "υսᴜцμ",
    v: "νѵᴠ",
    w: "ԝωᴡѡ",
    x: "хχХΧ",
    y: "уүʏУΥγ",
    z: "ᴢΖ",
    ".": "。․‧｡",
    "-": "‐‑‒–—−",
    "'": "’‘ʼ",
  }).flatMap(([plain, lookalikes]) => [...lookalikes].map((c) => [c, plain] as const)),
);
/** First code point of letter sets that run A to Z: circled, squared, and flag letters. */
const ALPHABETS = [0x1f130, 0x1f150, 0x1f170, 0x1f1e6];

/** Plain letters for checking only, so the filters see what a reader sees. Never saved or shown. */
function fold(text: string): string {
  const plain = normalize(text).normalize("NFKD").replace(/\p{M}/gu, "");
  return Array.from(plain, (char) => {
    const known = LOOKALIKE.get(char);
    if (known) return known;
    const code = char.codePointAt(0)!;
    const start = ALPHABETS.find((first) => code >= first && code < first + 26);
    return start ? String.fromCharCode(97 + code - start) : char;
  }).join("");
}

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

const DIGIT_LETTERS: Record<string, string> = {
  "0": "o",
  "3": "e",
  "4": "a",
  "5": "s",
  "6": "g",
  "7": "t",
  "9": "g",
};
/** Reads symbols and digits inside a word as letters. Plain numbers, "455nm", "f(k)", and "$5" are left alone. */
const unleet = (text: string, one: "i" | "l") =>
  text
    .replace(/\S*\p{L}\S*/gu, (word) =>
      word.replace(/(?<![\d.])\d{2,}(?=\D)|[01345679]/g, (d, at: number) =>
        d.length > 1 && at === 0
          ? d
          : [...d].map((c) => (c === "1" ? one : (DIGIT_LETTERS[c] ?? c))).join(""),
      ),
    )
    .replace(/@(?=\p{L})|(?<=\p{L})@/gu, "a")
    .replace(/\$(?=\$*\p{L})|(?<=\p{L}\$*)\$/gu, "s")
    .replace(/!(?=\p{L})|(?<=\p{L})\|(?=\p{L})/gu, "i")
    .replace(/(?<=\p{L})\((?=\p{L})(?![^()]*\))/gu, "c")
    .replace(/(?<=\p{L}{2})\+(?![\p{L}\p{N}])/gu, "t");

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

export function isProfane(text: string): boolean {
  const plain = fold(text).toLowerCase();
  return [...new Set([plain, unleet(plain, "i"), unleet(plain, "l")])].some(
    (t) => matcher.hasMatch(t) || hasBrokenWord(t) || EXTRA.some((re) => re.test(t.replace(/'/g, ""))),
  );
}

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
  // Phone numbers. US area codes and exchanges start with 2 to 9, which leaves most data and dates alone.
  /(?<!\d|\d\.)(?:\+?1(?:\.(?=\d{3}[.-])|[\s/_-]*))?\(?[2-9]\d{2}\)?[\s./_-]*[2-9]\d{2}[\s./_-]*\d{4}(?!\d)/,
  /\+\d{1,3}(?:[\s().-]+\d{2,4}){3,}(?!\d)|\+\d{9,}/,
  /\b(?:call|text|txt)(?:\s+me)?(?:\s+(?:at|on))?\s*:?\s*\d{3}[\s.-]?\d{4}(?!\d)/i,
  /\bmy\s+(?:phone\s+|cell\s+)?(?:number|cell|phone|digits)(?:\s+is|\s*:)?\s*\d{3}[\s.-]?\d{4}(?!\d)/i,
];

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** Ten digits written one at a time, in numerals or words. A sorted list is data, not a phone number. */
function hasSpacedPhone(text: string): boolean {
  const digits = text.replace(/\b(?:oh|zero|one|two|three|four|five|six|seven|eight|nine)\b/gi, (w) =>
    String(Math.max(0, NUMBER_WORDS.indexOf(w.toLowerCase()))),
  );
  return (digits.match(/(?<![\d.]|\d[\s,._-]+)(?:\d[\s._-]+){9,10}\d(?![\d.])/g) ?? []).some((run) => {
    const d = run.replace(/\D/g, "");
    return /^1?[2-9]\d\d[2-9]\d{6}$/.test(d) && d !== [...d].sort().join("");
  });
}

export function hasContactInfo(text: string): boolean {
  const plain = fold(text);
  const digits = plain.replace(/(?<=\d)o(?=[\d\s.-])/gi, "0").replace(/(?<=[\d\s.-])[lI|](?=\d)/g, "1");
  return CONTACT.some((re) => re.test(plain) || re.test(digits)) || hasSpacedPhone(digits);
}

export const NICKNAME = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$/;
/** Returns what's wrong with a nickname, or null. */
export function nicknameProblem(raw: string): string | null {
  const name = normalize(raw);
  if (name.length < 2 || name.length > 24) return "Nicknames are 2 to 24 characters.";
  if (!NICKNAME.test(name)) return "Use letters, numbers, spaces, periods, dashes, or underscores.";
  if (hasContactInfo(name)) return "Nicknames can't include links or contact info.";
  if (isProfane(name)) return "Pick a different nickname.";
  if (/grade[ ._-]*a[ ._-]*team|(?<!b)admin|moderator/i.test(name)) return "That name is reserved.";
  return null;
}
