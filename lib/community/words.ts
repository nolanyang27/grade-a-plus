// Word lists for lib/community/text.ts. Everything here runs on text that is already folded to plain lowercase letters.
import { DataSet, englishDataset, pattern } from "obscenity";

/** The library's list, minus entries that block ordinary schoolwork, plus phrases from real classes that are fine. */
export const dataset = new DataSet<{ originalWord: string }>()
  .addAll(englishDataset)
  // Too broad: "ABO blood type", "Fk = μk N", "propanal", "Tyrannus", "invagination". Narrower ones are added below.
  .removePhrasesIf((p) => ["abo", "fuck", "anal", "anus", "vagina"].includes(p.metadata?.originalWord ?? ""))
  .addPhrase((p) =>
    [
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
      "rape of nan",
      "rape of belgium",
      "rape of the",
      "rape of lucre",
      "rape of perse",
      "rape of proser",
      "rapeseed",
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
      "chink in the",
      "chink in his",
      "chink in her",
      "chink in their",
      "chink in its",
      "chinks in",
      "vinegrow",
      "traffick",
      "account of sex",
      "basis of sex",
      "sex discrimination",
      "sex equality",
      "niggard",
      // Literature and art
      "dickinson",
      "moby dick",
      "moby-dick",
      "philip k. dick",
      "cummings",
      "cum laude",
      "cumae",
      "assonan",
      "cuckold",
      "feck",
      "incestuous",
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
      "sex chromosome",
      "sex cell",
      "sex ratio",
      "sex-linked",
      "sex linked",
      "sex linkage",
      "sex-linkage",
      "sex hormone",
      "sex determination",
      "sex-determin",
      "sex trait",
      "sex organ",
      "sex characteristic",
      "sex differences",
      "biological sex",
      "opposite sex",
      "same sex",
      "same-sex",
      "sex and gender",
      "sex or gender",
      "tit for tat",
      "tit-for-tat",
      // "if CK rises": the library reads "f ck" as a word. Broken-up words are caught by BROKEN instead.
      "f ck",
    ].reduce(
      (phrase, term) => phrase.addWhitelistedTerm(term),
      p
        .setMetadata({ originalWord: "fuck" })
        .addPattern(pattern`f[?]ck`)
        .addPattern(pattern`|fuk`)
        .addPattern(pattern`|fu|`)
        .addWhitelistedTerm("fick")
        .addWhitelistedTerm("kung fu")
        .addWhitelistedTerm("kung-fu"),
    ),
  );

/** Respellings, masked words, and things the library leaves out. */
export const EXTRA: RegExp[] = [
  /\b(?:fvck|phu+c?k|fu+q|fcuk|fck|fk(?:n|ing|er|ed)|fk (?:yo)?u|fk (?:off|this|that))\b/,
  /\b(?:bi[ao]tch|azz(?:hole)?|shyt|sht|niqqa|wtf|stfu|gtfo|milf|thot|cock ?sucker)s?\b/,
  /\b(?:dumb|jack|bad|fat|smart|lazy|horse|your|my|his|her) ?ass(?:es)?\b/,
  /\banal(?:ly)?\b(?! (?:fin|canal))|\banus(?:es)?\b|\bv[ae]?gin[ae]s?\b/,
  // Masked: f*ck, s**t, n***er. "f*k" and "c*t" alone stay allowed because they're multiplication.
  /\bf(?:[*#%]c|[*#%]{2})k|\b[fs]\*{3,}|\bsh[*#%]+t\b|\bs[*#%]{2}t\b|\bb[*#%]{1,3}t?ch\b/,
  /\bc(?:[*#%]n|[*#%]{2})t\b|\bn[*#%]gg|\bn[*#%]{2,4}(?:er|a)s?\b|\ba[*#%]{2}hole|\bd[*#%]ck|\bp[*#%]{1,2}ss?y\b|\bwh[*#%]re/,
  // Telling someone to hurt themselves
  /\bkys\b|\b(?:kill|hang|neck) (?:yo)?ur ?sel(?:f|ves)\b/,
  // Slurs
  /\bspics?\b(?! and span)|(?<!operation )\bwetbacks?\b|\b(?:gook|beaner|coon|jap|paki|shemale|(?:towel|rag)head)s?\b/,
  /\bhomos\b|\b(?:a|an|you|ur|youre|no|such|that|this|lil|little) homo\b(?! (?:sapien|erectus|habilis|neander|naledi))/,
  // Spanish
  /\b(?:put[oa]s?|pendej[oa]s?|cabron(?:es)?|maricon(?:es)?|mierda|ching(?:a|ar|ada|ado|ate|on)|pinche|verga|culer[oa]s?|joder)\b/,
];

/** Refused when the letters are split up by spaces, dots, line breaks, or emoji: "f u c k", "sh-it", "nig ger". */
export const BROKEN = new Set(
  (
    "fuck fucker fuckers fucking fucked fck motherfucker shit shitty bullshit bitch bitches cunt cunts dick dicks cock " +
    "pussy slut sluts whore whores asshole assholes bastard nigger niggers nigga niggas faggot faggots kike chink " +
    "retard retarded tranny wetback rapist kys stfu wtf"
  ).split(" "),
);
