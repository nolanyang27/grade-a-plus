import "server-only";
import type { Question } from "@/lib/content/types";
import type { Answer, Feedback, Guide, PublicQuestion, TopicLink } from "./types";

export type Response = { choice?: string; value?: string; text?: string; points?: boolean[] };
export type Attempt = { correct: boolean; xp: number; response: Response | null; capped?: boolean };

/** Reads what a student would type: "1,200", "-3.5", "6.02e23". Null when it isn't a number. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(/[\u2212\u2013]/g, "-");
  if (!/^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?(e[+-]?\d{1,3})?$/i.test(clean) || !/^[^e]*\d/i.test(clean))
    return null;
  const value = Number(clean.replaceAll(",", ""));
  return Number.isFinite(value) ? value : null;
}

/** Null when the answer doesn't fit the question. Written answers are scored by the student, not here. */
export function grade(
  q: Question,
  order: string,
  answer: Answer,
): { correct: boolean; response: Response } | null {
  if (q.kind === "mcq" && "choice" in answer) {
    const choice = order[answer.choice];
    return choice ? { correct: choice === q.answer, response: { choice } } : null;
  }
  if (q.kind === "numeric" && "value" in answer) {
    const { value, tolerance } = q.numeric!;
    const given = parseNumber(answer.value);
    if (given === null) return null;
    // The last term forgives binary rounding: 0.3 is within 0.1 of 0.2.
    const correct = Math.abs(given - value) <= tolerance + 1e-9 * Math.max(1, Math.abs(value));
    return { correct, response: { value: answer.value.trim() } };
  }
  return null;
}

/** 70% of the points counts as right, the same bar as a topic quiz. */
export const selfScorePassed = (points: boolean[]) =>
  points.length > 0 && points.filter(Boolean).length / points.length >= 0.7;

/** Lists what may be sent instead of deleting what may not, so a new content field can't leak by default. */
export function publicQuestion(q: Question, order: string, unit: string): PublicQuestion {
  const s = q.stimulus;
  return {
    id: q.id,
    unit,
    kind: q.kind,
    prompt: q.prompt,
    ...(q.kind === "mcq" && { choices: [...order].map((id) => q.choices!.find((c) => c.id === id)!.text) }),
    ...(q.numeric?.unit && { unitHint: q.numeric.unit }),
    ...(s && {
      stimulus: {
        type: s.type,
        content: s.content,
        alt: s.alt,
        caption: s.caption,
        credit: s.credit && `${s.credit} (${s.license})`,
        source: [s.source.label, s.source.locator].filter(Boolean).join(", "),
      },
    }),
  };
}

export const guide = (q: Question, text: string): Guide => ({
  text,
  rubric: q.rubric?.map((r) => r.point) ?? [],
  explanation: q.explanation,
});

/** Everything about the answer. Only for a question this student has already answered. */
export function feedback(q: Question, order: string, attempt: Attempt, topic?: TopicLink): Feedback {
  const { correct, xp, capped } = attempt;
  const r = attempt.response ?? {};
  const base = { correct, xp, capped, ...(topic && { topic }) };
  if (q.kind === "mcq")
    return {
      ...base,
      kind: "mcq",
      chosen: r.choice ? order.indexOf(r.choice) : -1,
      answer: order.indexOf(q.answer!),
      explanations: [...order].map((id) => q.choices!.find((c) => c.id === id)!.explanation),
    };
  if (q.kind === "numeric")
    return {
      ...base,
      kind: "numeric",
      given: r.value ?? "",
      value: [q.numeric!.value.toLocaleString("en-US", { maximumSignificantDigits: 12 }), q.numeric!.unit]
        .filter(Boolean)
        .join(" "),
      explanation: q.explanation!,
    };
  return { ...base, kind: "frq", points: r.points ?? [], ...guide(q, r.text ?? "") };
}
