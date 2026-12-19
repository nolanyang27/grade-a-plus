// Word lists for lib/community/text.ts, matched against text already folded to plain lowercase letters.
// The entries are base64 so that a public repo doesn't show a page of slurs.
// To add a word, run `node -p 'btoa("word")'` and put the result in WORDS. To read one, `node -p 'atob("d29yZA==")'`.
import { DataSet, englishDataset, parseRawPattern } from "obscenity";

const decode = (list: string[]) => list.map((entry) => atob(entry));
const pattern = (entry: string) => new RegExp(atob(entry));

/** Refused as whole words, with or without an "s". */
const WORDS = decode([
  "c2V4eQ==",
  "cmFwZXk=",
  "dGl0dHk=",
  "dGl0dGllcw==",
  "dGlkZGllcw==",
  "dGl0aWVz",
  "cG5pcw==",
  "cGVuMTU=",
  "c3RmdQ==",
  "Z3Rmbw==",
  "d3Rm",
  "bWlsZg==",
  "dGhvdA==",
  "c2h5dA==",
  "c2h0",
  "bmlxcWE=",
  "ZmN1aw==",
  "ZnZjaw==",
  "ZmNr",
  "Z29vaw==",
  "YmVhbmVy",
  "Y29vbg==",
  "amFw",
  "cGFraQ==",
  "c2hlbWFsZQ==",
  "dG93ZWxoZWFk",
  "cmFnaGVhZA==",
]);

/** Library entries that block ordinary schoolwork. Narrower patterns below replace them. */
const TOO_BROAD = decode([
  "YWJv",
  "ZnVjaw==",
  "YW5hbA==",
  "YW51cw==",
  "dmFnaW5h",
  "cGVuaXM=",
  "cmFwZQ==",
  "c2VtZW4=",
  "c2V4",
  "aW5jZXN0",
  "dGl0",
]);
const REPLACEMENTS = decode(["Zls/XWNr", "fGZ1aw==", "fGZ1fA=="]);

/** Names, titles, and terms from real classes that contain something the library refuses. */
const SCHOOLWORK = [
  // History
  "shiite",
  "assyr",
  "du fu",
  "tu fu",
  "fukushima",
  "fukuyama",
  "fukuoka",
  "georgy",
  "william the bastard",
  "bastard feudalism",
  "joseph hooker",
  "joe hooker",
  "general hooker",
  "gen. hooker",
  "thomas hooker",
  "hooker's",
  "dick cheney",
  "dick gregory",
  "dickey",
  "negro league",
  "negro spiritual",
  "negro improvement",
  "new negro",
  "american negro",
  "united negro",
  "negro act",
  "negro world",
  "negro artist",
  "negro speaks",
  "negro soldier",
  "negro family",
  "negro history",
  "rio negro",
  "gato negro",
  "mar negro",
  "pelo negro",
  "color negro",
  "en negro",
  "cafe negro",
  "vinegrow",
  "traffick",
  // Literature and art
  "dickinson",
  "moby dick",
  "moby-dick",
  "philip k. dick",
  "cummings",
  "cum laude",
  "cumae",
  "assonan",
  "feck",
  "pissarro",
  "cockpit",
  "cockpits",
  "booby trap",
  "penistone",
  // Science and economics
  "assort",
  "cumin",
  "cumul",
  "fagus",
  "fagin",
  "retardant",
  "retarding",
  "retardation",
  "retarded potential",
  "bastard son",
  ...decode([
    "ZiBjaw==",
    "Y2hpbmsgaW4gdGhl",
    "Y2hpbmsgaW4gaGlz",
    "Y2hpbmsgaW4gaGVy",
    "Y2hpbmsgaW4gdGhlaXI=",
    "Y2hpbmsgaW4gaXRz",
    "Y2hpbmtzIGlu",
    "bmlnZ2FyZA==",
    "Y3Vja29sZA==",
    "Zmljaw==",
    "a3VuZyBmdQ==",
    "a3VuZy1mdQ==",
  ]),
];

export const dataset = new DataSet<{ originalWord: string }>()
  .addAll(englishDataset)
  .removePhrasesIf((p) => TOO_BROAD.includes(p.metadata?.originalWord ?? ""))
  .addPhrase((p) => {
    for (const entry of REPLACEMENTS) p.addPattern(parseRawPattern(entry));
    for (const term of SCHOOLWORK) p.addWhitelistedTerm(term);
    return p.setMetadata({ originalWord: "extra" });
  });

/** Respellings, masked words, Spanish, and words that are fine in class but not said about a person. */
export const PATTERNS: RegExp[] = [
  new RegExp(String.raw`\b(?:${WORDS.join("|")})s?\b`),
  ...[
    "XGIoPzpwaHUrYz9rfGZ1K3F8ZmsoPzpufGluZ3xlcnxlZCl8ZmsgKD86eW8pP3V8ZmsgKD86b2ZmfHRoaXN8dGhhdCkpXGI=",
    "XGIoPzpiaVthb110Y2h8YXp6KD86aG9sZSk/fGNvY2sgP3N1Y2tlcilzP1xi",
    "XGIoPzpkdW1ifGphY2t8YmFkfGZhdHxzbWFydHxsYXp5fGhvcnNlfHlvdXJ8bXl8aGlzfGhlcikgP2Fzcyg/OmVzKT9cYg==",
    "XGJmKD86WyojJV1jfFsqIyVdezJ9KWt8XGJbZnNdXCp7Myx9fFxic2hbKiMlXSt0XGJ8XGJzWyojJV17Mn10XGJ8XGJiWyojJV17MSwzfXQ/Y2hcYg==",
    "XGJjKD86WyojJV1ufFsqIyVdezJ9KXRcYnxcYm5bKiMlXWdnfFxiblsqIyVdezIsNH0oPzplcnxhKXM/XGJ8XGJhWyojJV17Mn1ob2xlfFxiZFsqIyVdY2t8XGJwWyojJV17MSwyfXNzP3lcYnxcYndoWyojJV1yZQ==",
    "XGJzcGljcz9cYig/ISBhbmQgc3Bhbil8KD88IW9wZXJhdGlvbiApXGJ3ZXRiYWNrcz9cYg==",
    "XGJob21vc1xifFxiKD86YXxhbnx5b3V8dXJ8eW91cmV8bm98c3VjaHx0aGF0fHRoaXN8bGlsfGxpdHRsZSkgaG9tb1xiKD8hICg/OnNhcGllbnxlcmVjdHVzfGhhYmlsaXN8bmVhbmRlcnxuYWxlZGkpKQ==",
    "XGIoPzpwdXRbb2Fdcz98cGVuZGVqW29hXXM/fGNhYnJvbig/OmVzKT98bWFyaWNvbig/OmVzKT98bWllcmRhfGNoaW5nKD86YXxhcnxhZGF8YWRvfGF0ZXxvbil8cGluY2hlfHZlcmdhfGN1bGVyW29hXXM/fGpvZGVyKVxi",
    "XlteYS16XSooPzooPzpwZW5pcyg/OmVzKT98dmFnaW5hcz98YW51cyg/OmVzKT98dGl0cz98c2VtZW4pfHNleHxyYXBlfGFuYWwpKD86W15hLXpdKyg/Oig/OnBlbmlzKD86ZXMpP3x2YWdpbmFzP3xhbnVzKD86ZXMpP3x0aXRzP3xzZW1lbil8c2V4fHJhcGV8YW5hbHxsb2x8bG1hb3xoYSg/OmhhKSspKSpbXmEtel0qJA==",
    "XGIoPzpteXx5b3VyfHVyfHlvfGhpc3xoZXIpICg/Olx3KyApPyg/OnBlbmlzKD86ZXMpP3x2YWdpbmFzP3xhbnVzKD86ZXMpP3x0aXRzP3xzZW1lbilcYig/ISAoPzpkaWFncmFtfHF1ZXN0aW9ufG5vdGVzfHNlY3Rpb258bW9kZWwpKQ==",
    "XGIoPzp5b3V8dXx1cnx5b3VyZXxoZSBpc3xoZXN8c2hlIGlzfHNoZXN8d2hhdHxzdWNoKSAoPzooPzphcmV8c3VjaHxhfGFufHRvdGFsfGJpZ3xodWdlfGxpdHRsZXxzdHVwaWR8YWJzb2x1dGV8Y29tcGxldGUpICkqKD86cGVuaXN8dmFnaW5hfGFudXN8dGl0KSg/OmU/cyk/XGIoPyEgYm9uZSk=",
    "XGIoPzppc3xhcmUpIHN1Y2ggKD86YW4/ICk/KD86XHcrICk/KD86cGVuaXN8dmFnaW5hfGFudXN8dGl0KVxifFxiKD86eW91fHV8dXJ8eW91cmUpICg/OmFyZSApPyg/OmEgKT9yYXBpc3RzP1xi",
    "XGIoPzpzdWNrXHcqfGxpY2tcdyp8Z3JhYlx3KnxzZW5kfGVhdFx3Knxsb3Zlcz98d2FudHM/fGxpa2VzP3xiaWd8dGlueXxodWdlfG5pY2V8aGFpcnkpICg/Oig/Om1lfHNvbWV8YmlnfHRob3NlfG5pY2V8YXxvbnx0aGF0KSApKig/OnBlbmlzKD86ZXMpP3x2YWdpbmFzP3xhbnVzKD86ZXMpP3x0aXRzP3xzZW1lbilcYg==",
    "KD88IVxiKD86Z3JlYXR8Ymx1ZXxjb2FsfG1hcnNofHdpbGxvd3xjcmVzdGVkfHRhaWxlZHx0dWZ0ZWR8YXp1cmV8dmFyaWVkKSApXGJ0aXRzXGI=",
    "XGIoPzpoYXN8Z290fG5pY2V8dGhvc2V8bG92ZXM/fHNoZXx5b3V8dXx5b3V2ZSkgKD86KD86c29tZXxyZWFsbHl8c3VjaHxnb3R8aGFzfGhhdmUpICkqKD86Z3JlYXR8Ymx1ZSkgdGl0c1xi",
    "XGJhbmFsKD86bHkpP1xiKD8hICg/OmZpbnxjYW5hbHxzcGhpbmN0ZXJ8c3RhZ2V8cGhhc2V8cmV0ZW50aXZlfHJldGVudGlvbnxleHB1bHNpdmV8Z2xhbmR8Zml4YXRpb258cmVnaW9ufHBvcmV8b3BlbmluZ3xjYW5jZXJ8Y2F2aXR5KXwsPyAoPzphbmQgKT9waGFsbGljKQ==",
    "XGIoPzpwZW5pc3xhbnVzfGFuYWx8dGl0fHZhZ2luYSlbIC1dPyg/OmZhY2V8aGVhZHxicmVhdGh8bGlwcylzP1xi",
    "XGIoPzppfHdlfHlvdXx1fGxldHN8d2FubmF8Z29ubmEpICg/Olx3KyApezAsM30oPzpoYXZlfGhhZHxoYXZpbmd8d2FudHxnZXR8Z290fG5lZWR8ZG98bG92ZXxsaWtlfGdpdmUpICg/Oig/OnNvbWV8Z29vZHxncmVhdHxob3QpICkqc2V4XGIoPyFbIC1dKD86Y2VsbHxjaHJvbXxsaW5rfHJhdGlvfGVkXGJ8ZWR1Y3xob3Jtb25lfGRldGVybWlufHRyYWl0fG9yZ2FufGRpc2NyaW18ZGlmZmVyfGFuZCBnZW5kZXJ8b3IgZ2VuZGVyfGNoYXJhYykp",
    "XGJ3YW5uYSBzZXhcYnxcYnNleCAoPzp3aXRofG9uKSAoPzptZXx5b3V8dXx1cnx5b3VyfG15fGhpbXxoZXJ8dGhlbSlcYnxcYig/OmhvdHxyb3VnaHxnb29kfGdyZWF0fGZyZWV8b3JhbHxnYXkpIHNleFxifFxic2V4KD86dGluZ3x0ZWR8dHN8IHRhcGVzP3wgdG95cz98IGRvbGxzPylcYg==",
    "XGIoPzppbGx8aW18aW1hfGltbWF8aXx3ZXxsZXRzKSAoPzooPzp3aWxsfGFtfGFyZXxqdXN0fGdvbm5hfGdvaW5nIHRvfHdhbm5hfHdhbnQgdG98c2hvdWxkfHdvdWxkfGNvdWxkfG1pZ2h0fGdvdHRhKSApKnJhcGVcYnxcYnJhcGUgKD86eW91fHV8dXJ8eW91cnx5YXxtZSlcYnxcYnJhcGVkICg/Om1lfHVzfHlvdXx1KVxi",
  ].map(pattern),
];

/** Fine in a sentence about biology, history, or a novel. Not fine as a nickname or a group name. */
export const NOT_IN_NAMES = pattern(
  "XGIoPzpwZW5pcyg/OmVzKT98dmFnaW5hcz98YW51cyg/OmVzKT98YW5hbHxzZW1lbnxpbmNlc3R8cmFwKD86ZVtkc10/fGlzdHM/KXx0aXRzP3xzZXh8a1tteV1zfHN1aWNpZCg/OmV8YWwpKVxifFxiKD86a2lsbHxoYW5nfG5lY2spICg/OnlvKT91ciA/c2VsKD86Znx2ZXMpXGI=",
);

/** Refused when the letters are split up by spaces, dots, line breaks, or emoji. */
export const BROKEN = new Set(
  decode([
    "ZnVjaw==",
    "ZnVja2Vy",
    "ZnVja2Vycw==",
    "ZnVja2luZw==",
    "ZnVja2Vk",
    "ZmNr",
    "bW90aGVyZnVja2Vy",
    "c2hpdA==",
    "c2hpdHR5",
    "YnVsbHNoaXQ=",
    "Yml0Y2g=",
    "Yml0Y2hlcw==",
    "Y3VudA==",
    "Y3VudHM=",
    "ZGljaw==",
    "ZGlja3M=",
    "Y29jaw==",
    "cHVzc3k=",
    "c2x1dA==",
    "c2x1dHM=",
    "d2hvcmU=",
    "d2hvcmVz",
    "YXNzaG9sZQ==",
    "YXNzaG9sZXM=",
    "YmFzdGFyZA==",
    "bmlnZ2Vy",
    "bmlnZ2Vycw==",
    "bmlnZ2E=",
    "bmlnZ2Fz",
    "ZmFnZ290",
    "ZmFnZ290cw==",
    "a2lrZQ==",
    "Y2hpbms=",
    "cmV0YXJk",
    "cmV0YXJkZWQ=",
    "dHJhbm55",
    "d2V0YmFjaw==",
    "c3RmdQ==",
    "d3Rm",
  ]),
);
