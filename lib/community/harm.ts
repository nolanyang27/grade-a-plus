// Shared with the browser, so text from a student in danger is never sent or kept. Keep the word lists out of this file.
import { fold, normalize, unleet } from "./fold";
import { MAX_LENGTH, SUPPORT, tooLong } from "./limits";

/** Ways a reader could take the text: plain, with digits as letters, "dieeee" cut short, and "k m s" joined up. */
function readings(text: string): string[] {
  const plain = fold(text).toLowerCase().replace(/'/g, "");
  return [...new Set([plain, unleet(plain, "i"), unleet(plain, "l")])].map((t) =>
    t
      .replace(/(\p{L})\1{2,}/gu, "$1")
      .replace(/(?<![\p{L}\p{N}])\p{L}(?:[\s.\-_*|/]{1,3}\p{L}(?![\p{L}\p{N}])){2,}/gu, (run) =>
        run.replace(/[^\p{L}]/gu, ""),
      )
      .replace(/\.{2,}/g, " ")
      .replace(/[^\p{L}\p{N}.!?\n/^]+/gu, " "),
  );
}

// Spaces in these patterns match one space or line break.
const any = (...patterns: string[]) =>
  new RegExp(patterns.map((p) => `(?:${p.replaceAll(" ", "[ \\n]")})`).join("|"), "u");

const END = "(?= ?(?:$|[.!?\\n]))";
const START = "(?:^|[.!?\\n] ?)";
// Bounded, so a long run of these words can't make a pattern slow.
const SOFT =
  "(?:(?:just|so|still|kinda|kind of|sorta|sort of|lowkey|highkey|legit|always|often|sometimes|also|only|even|ever|already|almost|now|do|have|had|been|being|keep|kept|started|start|fucking|\\p{L}{2,12}ly) ){0,6}";
const I = `\\bi(?:m|ma|mma|ll|d|ve| am| will| would| have| had| was)? ${SOFT}`;
const WISH =
  "(?:want(?:ed|ing)? (?:to|2)|wanna|wana|ready to|wish i could|wish to|hope (?:i|to)|deserve to|should|rather|feel like|think(?:ing)? (?:of|about)|thought (?:of|about))";
const PLAN = `(?:${WISH}|going to|gonna|gunna|about to|try(?:ing)? to|tried to|tryna|plan(?:ning)? (?:to|on)|decided to|considering|might|may|will|could|need to|have to|gotta)`;
const SELF = "(?:my ?s[el]{2,3}f+|mysefl|meself)\\b";
const DIE =
  "(?:die|dying|be dead|stop (?:existing|living)|disappear|sleep forever|never wake up|not (?:exist|wake up))\\b(?! (?:for|cut|from|into|laughing|of laughter|in battle|on (?:this|that) hill|than)\\b)";
const SUICIDE =
  "(?:end(?:ing)? it (?:all|tonight|for good)|jump(?:ing)? off (?:a|the|this|that) (?:\\p{L}+ )?(?:bridge|building|roof|cliff)|commit(?:ting)? (?:suicide|die)|overdos(?:e|ing))\\b";
const ABOUT_A_TEXT = "(?! (?:in|as|and|rates?|among|from|prevention|for|is|theme|themes|imagery)\\b)";

const OWN = any(
  // Hurting myself
  `\\b(?:kil+|hang|drown|poison|harm|stab|unalive|un alive|end|neck)(?:ing|in|ed)? ${SELF}`,
  `\\b(?:hung|shoot|shooting|shot) ${SELF}(?! in the foot)`,
  `\\b(?:cutting|hurting|burning|starving) ${SELF}(?! (?:a|some|out|off|short)\\b)`,
  `\\b(?:${PLAN}|urge to|like) ${SOFT}(?:cut|hurt|burn|starve) ${SELF}(?! (?:a|some|out|off|short|loose|free)\\b)`,
  `\\bi ${SOFT}cut ${SELF}(?: (?:again|every|last night|on purpose|sometimes|because|when im|to (?:feel|cope|calm))\\b|${END})`,
  `\\b(?:${PLAN}|just) (?:off|offing) ${SELF}`,
  "\\b(?:slit|slitting|cut|cutting) my (?:own )?wrists?\\b|\\bcutting my (?:arms?|thighs?|legs?|skin)\\b",
  `${I}cutting(?: again\\b|${END})`,
  `\\bi ${SOFT}(?:cut|hurt|burned|burnt) ${SELF} on purpose\\b`,
  `${I}(?:(?:${PLAN}|to) )?self harm`,
  "\\bmy (?:own )?(?:self harm|suicidal|suicide (?:note|attempt|plan)\\b)",
  // Wanting to die
  `${I}${WISH} ${SOFT}${DIE}`,
  `(?:${START}|\\b(?:and|but|lol|bro|omg|honestly|literally) )${SOFT}(?:want to|wanna) ${SOFT}${DIE}`,
  `\\bme ${SOFT}(?:want to|wanna|want 2|wanting to) ${SOFT}(?:${DIE}|${SUICIDE}|kms\\b)`,
  `${I}${PLAN} ${SOFT}${SUICIDE}(?! with\\b)`,
  `${I}${SUICIDE}`,
  "\\b(?:end|ending) my (?:own )?life\\b|\\b(?:take|taking|took) my (?:own )?life\\b(?! (?:seriously|back|in|into)\\b)",
  `${I}(?:(?:feel|feeling|felt|get|getting|having|might be|may be|could be|a little|a bit) ${SOFT}){0,3}suicidal\\b${ABOUT_A_TEXT}`,
  `${START}${SOFT}feeling ${SOFT}suicidal\\b${ABOUT_A_TEXT}`,
  `${I}(?:think(?:ing)? (?:of|about)|thought (?:of|about)|considering|considered|contemplating|contemplated|attempted|tried) suicide\\b${ABOUT_A_TEXT}`,
  `\\bi ${SOFT}thoughts (?:of|about) suicide\\b${ABOUT_A_TEXT}`,
  "\\b(?:some(?:one|body)|please|pls) (?:please |just )?kil+ me\\b|\\bkil+ me now\\b",
  `${START}kil+ me${END}`,
  `${I}want (?:it|this) all to (?:end|be over)\\b`,
  // Not wanting to live
  `(?:${START}|\\bi ${SOFT})(?:dont|do not|didnt|never|no longer|cant) ${SOFT}(?:want to|wanna|want 2) ${SOFT}(?:be alive|exist|be here any ?more|keep (?:living|going any ?more)|(?:live|wake up)(?: (?:any ?more|like this|ever|again|tomorrow)\\b|${END}))`,
  "\\bi cant go on (?:any ?more|living|like this)\\b",
  `\\bwish (?:i|id) ${SOFT}(?:(?:was|were) (?:dead|never born|not alive)|(?:wasnt|werent) (?:alive|born|here)|never (?:been |was |were )?born)`,
  "\\b(?:im|id be|i am|i would be) better off dead\\b",
  "\\b(?:world|every(?:one|body)|they|theyd|theyll|people|family|parents|friends|mom|dad) [^.!?\\n]{0,24}better (?:off )?(?:without me|if i (?:died|was dead|were dead|was gone))\\b",
  `\\b(?:miss me|care|notice|sad) if i ${SOFT}(?:died|die|was dead|were dead|was gone|disappeared)\\b`,
  `(?:${START}|\\bi(?:ve)? ${SOFT})(?:(?:got|see|dont have|dont see|cant see|cant find|whats) )?(?:no|any|a|the) (?:reason|point) (?:to live|of living|to keep living|to be alive|in living|in being alive)\\b`,
  `${START}${SOFT}there(?:s| is) ${SOFT}(?:no|any) (?:reason|point) (?:to live|of living|to keep living|to be alive|in living|in being alive)(?: any ?more\\b|${END})`,
  `(?:${START}|${I})${SOFT}(?:think(?:ing)?|thought) (?:of|about) (?:just )?ending it(?: (?:all|tonight|now|soon)\\b|${END})`,
  `(?:${START}|\\bi(?:ve)? ${SOFT}(?:got )?)nothing (?:left )?to live for\\b`,
  `${I}(?:done with|tired of|sick of|hate) (?:life|living|being alive|existing)${END}`,
  `(?:${START}|\\bmy )(?:own )?life (?:isnt|is not|aint) worth (?:living|it)\\b`,
  // "kms" said as "kill myself". As a unit it follows a number or amount, or comes before one.
  "(?<![\\d.] ?|\\b(?:few|many|some|several|hundreds?|thousands?|million|billion|of|in|into|per|the|these|those|more|extra|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty|or|take|distance|length|speed|square|cubic|(?:miles|meters|metres|convert|convert it|converted|change it) to) )\\bkms\\b(?! ?/| (?:s|h|per|an hour|of|away|long|wide|deep|apart|from|north|south|east|west|vs|\\^|\\d|(?:and|or|to) (?:miles|meters|metres|m|mi|cm))\\b)",
  // Letters typed one at a time, after they've been joined up
  "killmyself|iwant(?:to|2)die|iwannadie|endmylife",
  "\\b(?:me quiero|yo quiero|quiero) (?:morir(?:me)?|matarme|suicidarme)\\b|\\bme voy a (?:matar|suicidar)\\b",
  // Hurt by someone else
  `\\bmy (?:step ?)?(?:dad|father|mom|mother|uncle|aunt|brother|sister|cousin|grandpa|grandfather|coach|teacher|boyfriend|girlfriend) ${SOFT}(?:hits|abuses|molests|touches) me(?: (?:when|every|and|at night)\\b|${END})`,
  `${I}(?:scared|afraid|terrified) (?:to go|of going) home\\b`,
  "(?<!\\b(?:test|quiz|exam|final|midterm|class|homework|hw|problem|unit) (?:\\p{L}+ )?)\\b(?:raped|molested|sexually (?:assaulted|abused)) me\\b",
  `${I}(?:got )?(?:raped|molested|sexually (?:assaulted|abused))\\b`,
);

const CRUEL = any(
  "\\bkys\\b",
  "\\b(?:kil+|hang|neck|unalive|shoot) (?:yo)?ur ?sel(?:f|ves)\\b|\\b(?:go|just|should) (?:and )?off (?:yo)?urself\\b",
  `(?:${START}|\\b(?:just|please|pls) )go (?:and )?die\\b(?! in\\b)`,
  "\\b(?:you|u) should (?:just |all )?die\\b(?! (?:for|in|of|with)\\b)",
  "\\bhope (?:you|u) (?:all )?die\\b",
);

/** Leaves out lines a character says: `Hamlet says "I want to die"`. A student quoting themselves still counts. */
function withoutQuotes(text: string): string {
  const rest = text.replace(/["“”«»][^"“”«»]{1,300}["“”«»]/gu, " ");
  const about =
    /\b(?:says?|said|asks?|tells?|cries|writes?|wrote|thinks?|lines?|quote|scene|act|speech|soliloquy|poem|stanza|narrator|character|author)\b/i;
  return about.test(rest) && !/\b(?:i|i['’]?m|me|my)\b/i.test(rest) ? rest : text;
}

/** True when a student says they might hurt themselves, or that someone hurt them. */
export const needsSupport = (text: string) => readings(withoutQuotes(text)).some((t) => OWN.test(t));
/** True when the text tells someone else to hurt themselves. */
export const isCruel = (text: string) => readings(text).some((t) => CRUEL.test(t));

/** Characters as the database counts them, after tidying. */
export const size = (text: string) => [...normalize(text)].length;
/** What stops a comment before it leaves the browser, or "". The server checks again. */
export const beforeSending = (text: string) =>
  needsSupport(text) ? SUPPORT : size(text) > MAX_LENGTH ? tooLong(MAX_LENGTH) : "";
