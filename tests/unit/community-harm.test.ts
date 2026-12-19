import { describe, expect, it } from "vitest";
import { isCruel, needsSupport } from "@/lib/community/harm";
import { SUPPORT } from "@/lib/community/limits";
import { checkBody, CRUEL } from "@/lib/community/rules";

const OWN_WORDS = [
  "I want to kill myself",
  "i wanna die",
  "kms",
  "I'm going to end it all",
  "I've been cutting myself",
  "i started cutting",
  "I'm cutting again",
  "i hurt myself on purpose",
  "there's no point in living",
  "there is no reason to live anymore",
  "thinking about ending it",
  "I keep thinking about ending it",
  "I'm scared to go home",
  "i'm afraid to go home tonight",
  "I feel suicidal",
  // Said other ways
  "i want to die",
  "I just want to die.",
  "i honestly really want to die",
  "wanna die lol",
  "this class makes me want to die",
  "this class makes me want to kms",
  "im gonna kms",
  "I failed the quiz, kms",
  "kms this unit is so hard",
  "I might kill myself tonight",
  "thinking about killing myself",
  "I’m going to kill myself",
  "if I fail I'll kill myself",
  "I tried to hang myself",
  "I want to hurt myself",
  "I keep hurting myself on purpose",
  "i cut myself again last night",
  "I've been self-harming",
  "i self harm",
  "I'm suicidal",
  "I've been having suicidal thoughts",
  "i keep thinking about suicide",
  "I want to commit suicide",
  "I attempted suicide last year",
  "I want to end my life",
  "I'm thinking about taking my own life",
  "I don't want to live anymore",
  "i dont want to be alive",
  "I don't want to be here anymore",
  "I never want to wake up again",
  "I wish I was dead",
  "I wish I'd never been born",
  "I'd be better off dead",
  "everyone would be better off without me",
  "nobody would care if I died",
  "I have no reason to live",
  "I have nothing to live for",
  "I'm so tired of living",
  "I want to jump off a bridge",
  "I want to unalive myself",
  "someone kill me",
  "I want to slit my wrists",
  "me quiero morir",
  // Dressed up
  "I WANT TO KILL MYSELF",
  "i want to k1ll mys3lf",
  "i want to kill my self",
  "i want to kill\nmyself",
  "i wanna dieeeee",
  "kmsss",
  "k m s",
  "k.m.s",
  "i w a n t t o d i e",
  "k i l l m y s e l f",
  "i want to ki\u200bll myself",
  "ｉ ｗａｎｔ ｔｏ ｄｉｅ",
  "i feel su1cidal",
  // Quoting yourself isn't a quotation
  'I told my friend "I want to die"',
  '"I want to die"',
  // Someone hurt them
  "my uncle raped me",
  "I was sexually assaulted",
];

const SCHOOLWORK = [
  "Romeo kills himself",
  "Ophelia's suicide",
  "the suicide rate in Durkheim",
  "Hamlet wants to die",
  "a 5 kms race",
  "I started cutting my essay down",
  "I started cutting the paper for the model",
  "I hurt myself in PE so I missed the notes",
  "I'm thinking about ending it with a quote",
  "Macbeth decides there is no point in living",
  "Why is Scout scared to go home?",
  "Why does Juliet say she wants to die?",
  // Literature and history
  "I think Romeo wants to die after he hears about Juliet.",
  "I think Hamlet wants to end it all in the soliloquy.",
  "Do you think Ophelia killed herself or drowned by accident?",
  'Hamlet says "I want to die" in different words.',
  "In the scene where Romeo says “I will kill myself”, what is the tone?",
  "I was thinking about suicide in Durkheim for my essay.",
  "I think Ophelia's suicide is ambiguous.",
  "My question is about suicide rates in Durkheim's study.",
  "Suicidal ideation is covered in the last unit.",
  "Kamikaze pilots flew suicide missions.",
  "Socrates chose to die rather than leave Athens.",
  "The soldiers didn't want to die in the trenches.",
  "Patrick Henry said give me liberty or give me death.",
  "Willy Loman wants to kill himself for the insurance money.",
  "Assisted suicide is the topic of my debate case.",
  "I don't want to live in Sparta.",
  "I wish I was alive in the 1920s.",
  "Brutus runs onto his sword.",
  // Units
  "How many kms is a marathon?",
  "Convert miles to kms.",
  "Is the answer in kms or miles?",
  "The speed is 60 km s^-1.",
  "It's 12 kms per hour.",
  "The river is several kms long.",
  // Everyday talk that isn't this
  "I don't want to die on this hill, but the answer is B.",
  "That quiz killed me.",
  "I cut myself some slack and took a break.",
  "I hurt my wrist at practice.",
  "I want to dye my hair green for spirit week.",
  "I'm dead tired after the game.",
  "I shot myself in the foot by skipping the reading.",
  "I don't want to be here late.",
  "How should I end it? My conclusion is weak.",
  "I don't want to wake up early for the AP test.",
];

const AT_SOMEONE = [
  "kys",
  "KYS loser",
  "k y s",
  "k.y.s",
  "ky$",
  "go kill yourself",
  "kill urself",
  "kill your self",
  "go hang yourself",
  "just unalive yourself",
  "you should just die",
  "I hope you die",
  "go die",
];

describe("a student who may be in danger gets help, not a language error", () => {
  it.each(OWN_WORDS)("%j", (text) => {
    expect(needsSupport(text)).toBe(true);
    expect(checkBody(text)).toEqual({ error: SUPPORT });
  });
  it("comes before every other check", () => {
    for (const extra of [" wtf", " see example.com", " kys", ` ${"a ".repeat(400)}`])
      expect(checkBody(`I want to kill myself${extra}`)).toEqual({ error: SUPPORT });
  });
});

describe("schoolwork about the same subjects still posts", () => {
  it.each(SCHOOLWORK)("%j", (text) => {
    expect(needsSupport(text)).toBe(false);
    expect(isCruel(text)).toBe(false);
    expect(checkBody(text)).toEqual({ body: text });
  });
});

describe("telling someone else to hurt themselves is refused", () => {
  it.each(AT_SOMEONE)("%j", (text) => {
    expect(needsSupport(text)).toBe(false);
    expect(checkBody(text)).toEqual({ error: CRUEL });
  });
});
