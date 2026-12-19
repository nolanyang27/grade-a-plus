// Shared with the browser. Keep the word lists out of this file.

/**
 * Cleans text for saving. Removes what a reader can't see and tidies spaces, but keeps "mc²" and "H₂O", because
 * flattening those would change what they say. \p{Cs} is half of an emoji, which the database refuses to store.
 */
export const normalize = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\p{Cf}\p{Co}\p{Cn}\p{Cs}\u034f\u115f\u1160\u2800\u3164\uffa0]/gu, "")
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
export function fold(text: string): string {
  const plain = normalize(text).normalize("NFKD").replace(/\p{M}/gu, "");
  return Array.from(plain, (char) => {
    const known = LOOKALIKE.get(char);
    if (known) return known;
    const code = char.codePointAt(0)!;
    const start = ALPHABETS.find((first) => code >= first && code < first + 26);
    return start ? String.fromCharCode(97 + code - start) : char;
  }).join("");
}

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
export const unleet = (text: string, one: "i" | "l") =>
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
