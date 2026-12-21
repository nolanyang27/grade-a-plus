import { z } from "zod";

// The contract for every content file. `strictObject` means a misspelled field is an error, not silence.
const short = (max: number) => z.string().trim().min(1).max(max);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase letters, numbers, and hyphens");
export const Status = z.enum(["draft", "review", "verified"]);
const day = z.union([z.date().transform((d) => d.toISOString().slice(0, 10)), z.iso.date()]);

export const Source = z.strictObject({
  label: short(300),
  kind: z.enum(["resource", "ced", "textbook", "primary", "reference", "web"]),
  url: z.url({ protocol: /^https$/ }).optional(),
  locator: short(200).optional(),
  accessed: day.optional(),
});

export const CourseFile = z.strictObject({
  id: slug,
  title: short(80),
  shortTitle: short(24),
  level: z.enum(["AP", "Honors", "CP"]),
  type: z.enum(["history", "science", "math", "english", "language", "social-science", "other"]),
  description: short(200),
  /** The exam's name in exam-dates.yaml. Leave it out and the course shows no exam date. */
  exam: short(80).optional(),
  /** A square picture under public/content/, such as "apush/icon.webp". Without one, the tile shows the short title. */
  image: short(200).optional(),
  /** Where it goes in the list. Lower comes first. */
  order: z.number().int().default(100),
  /** Empty means "Coming soon." */
  units: z.array(slug),
  status: Status,
});

export const ExamDatesFile = z.strictObject({
  source: z.url({ protocol: /^https$/ }),
  lateSource: z.url({ protocol: /^https$/ }).optional(),
  checked: day,
  exams: z.record(
    short(80),
    z
      .strictObject({ date: day, late: day.optional() })
      .refine((e) => !e.late || e.late > e.date, "late testing comes after the exam"),
  ),
});

export const UnitFile = z.strictObject({
  id: slug,
  number: z.number().int().min(0),
  title: short(100),
  subtitle: short(140).optional(),
  /** First and last year the unit covers. Required when there is a timeline. BCE years are negative. */
  years: z.tuple([z.number().int(), z.number().int()]).optional(),
  bigPicture: z.array(z.strictObject({ title: short(100), body: short(900) })).min(3).max(5),
  topics: z.array(slug).min(1),
  timeline: z.array(z.strictObject({ id: slug, date: z.coerce.string(), label: short(160), topic: slug })).optional(),
  processes: z
    .array(z.strictObject({ id: slug, title: short(120), steps: z.array(short(160)).min(3), topic: slug }))
    .optional(),
  categories: z
    .array(
      z.strictObject({
        id: slug,
        title: short(120),
        buckets: z.array(short(40)).min(2).max(3),
        items: z.array(z.strictObject({ text: short(120), bucket: short(40) })).min(4),
      }),
    )
    .optional(),
  formulas: z
    .array(z.strictObject({ id: slug, name: short(100), tex: short(500), note: short(300).optional(), topic: slug }))
    .optional(),
  status: Status,
  sources: z.array(Source),
});

const Check = z.strictObject({ by: short(80), at: day });

/** One printed page for a unit: how things changed and why, not a list of events. Short enough to fit the page. */
export const CheatSheetFile = z.strictObject({
  thesis: short(320),
  /** The name of the first column in `changes`. */
  rows: short(20).default("What changed"),
  /** The names of the other two. */
  columns: z.tuple([short(20), short(20)]),
  /** What changed, what it was like first, what it was like after. */
  changes: z.array(z.tuple([short(160), short(160), short(160)])).min(3).max(7),
  /** `**Bold**` and `*italics*` work in a point. */
  sections: z
    .array(z.strictObject({ title: short(44), points: z.array(short(300)).min(2).max(6) }))
    .min(6)
    .max(15),
  status: Status,
  checks: z.strictObject({ pass1: Check.optional(), pass2: Check.optional() }).default({}),
});
export const TopicFile = z.strictObject({
  id: slug,
  number: z.coerce.string(),
  title: short(120),
  dates: short(60).optional(),
  focus: short(300),
  /** The topic's main points on the unit's study guide, in the order they happened. Text and math only. */
  points: z.array(short(300)).min(3).max(6).optional(),
  cedRef: short(120).optional(),
  status: Status,
  checks: z.strictObject({ pass1: Check.optional(), pass2: Check.optional(), pass3: Check.optional() }).default({}),
  sources: z.array(Source),
});

export const TermFile = z.strictObject({
  id: slug,
  term: short(100),
  definition: short(400),
  whyItMatters: short(400),
  topic: slug,
  mustKnow: z.boolean(),
  kind: z.enum(["term", "person", "event", "law", "case", "concept", "formula", "other"]),
  aliases: z.array(short(80)).optional(),
  sources: z.array(Source),
});

export const CardFile = z.strictObject({
  id: slug,
  front: short(300),
  back: short(500),
  topic: slug,
  mustKnow: z.boolean().default(false),
  sources: z.array(Source),
});

const Letter = z.enum(["A", "B", "C", "D"]);
export const QuestionFile = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+\.[a-z0-9-]+\.q[a-z0-9-]+$/, 'looks like "apush.u5.q0042"'),
    topic: slug,
    kind: z.enum(["mcq", "numeric", "frq"]),
    stimulus: z
      .strictObject({
        type: z.enum(["text", "image", "table"]),
        content: short(4000),
        alt: short(300).optional(),
        caption: short(300).optional(),
        credit: short(200).optional(),
        license: short(100).optional(),
        source: Source,
      })
      .optional(),
    prompt: short(1500),
    choices: z.array(z.strictObject({ id: Letter, text: short(400), explanation: short(800) })).optional(),
    answer: Letter.optional(),
    numeric: z.strictObject({ value: z.number(), tolerance: z.number().min(0), unit: short(30).optional() }).optional(),
    /** Worked solution for numeric questions, or a model answer for free response. */
    explanation: short(2000).optional(),
    rubric: z.array(z.strictObject({ point: short(400) })).optional(),
    /** Ids from terms.yaml that this question tests. Never sent to students: one is often the answer. */
    terms: z.array(slug).optional(),
    skill: short(60).optional(),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    sources: z.array(Source),
    status: Status,
  })
  .superRefine((q, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (q.kind === "mcq") {
      if (q.choices?.map((c) => c.id).join("") !== "ABCD") fail("needs exactly four choices, A to D in order");
      if (!q.answer) fail("needs one answer");
      const texts = q.choices?.map((c) => c.text.toLowerCase()) ?? [];
      if (new Set(texts).size !== texts.length) fail("has duplicate choices");
    }
    if (q.kind === "numeric" && (!q.numeric || !q.explanation)) fail("numeric questions need a value and an explanation");
    if (q.kind === "frq" && !q.rubric?.length) fail("free-response questions need a rubric");
    if (q.stimulus?.type === "image" && !(q.stimulus.alt && q.stimulus.credit && q.stimulus.license))
      fail("image needs alt, credit, and license");
  });

/**
 * Questions about the school itself, for the question of the day. Plain text, multiple choice. A fact that changes, like
 * who chairs a department, gets an `until` date. After that day it's never asked, so a stale answer can't go out.
 */
export const SchoolFile = z.strictObject({
  name: short(60),
  checks: z.strictObject({ pass1: Check.optional(), pass2: Check.optional() }).default({}),
  questions: z.array(
    z
      .strictObject({
        id: z.string().regex(/^school\.q\d{3}$/, 'looks like "school.q001"'),
        prompt: short(400),
        choices: z.array(z.strictObject({ id: Letter, text: short(200), explanation: short(400) })),
        answer: Letter,
        until: day.optional(),
        sources: z.array(Source).min(1),
        status: Status,
      })
      .superRefine((q, ctx) => {
        if (q.choices.map((c) => c.id).join("") !== "ABCD")
          ctx.addIssue({ code: "custom", message: "needs exactly four choices, A to D in order" });
        const texts = q.choices.map((c) => c.text.toLowerCase());
        if (new Set(texts).size !== texts.length) ctx.addIssue({ code: "custom", message: "has duplicate choices" });
      }),
  ),
});

export type Status = z.infer<typeof Status>;
export type Source = z.infer<typeof Source>;
export type QuestionInput = z.infer<typeof QuestionFile>;
