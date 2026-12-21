// Reads content/school.yaml: questions about the school, asked as the question of the day. Used by content:check and
// content:build. Pure, so the scripts can run it.
import { existsSync, readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { checkBank } from "./bank";
import { SchoolFile } from "./schema";
import type { Question } from "./types";

/** What every school question counts toward. It is no real topic, so nothing else ever looks it up. */
export const SCHOOL_TOPIC = "school";

export type SchoolQuestion = Question & { until?: string };
export type School = { name: string; questions: SchoolQuestion[] };
export type SchoolReport = { school: School | null; errors: string[]; warnings: string[] };

export function compileSchool(path: string): SchoolReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!existsSync(path)) return { school: null, errors, warnings };
  let raw: unknown;
  try {
    raw = parseYaml(readFileSync(path, "utf8"));
  } catch (error) {
    return { school: null, errors: [`${path}: ${(error as Error).message.split("\n")[0]}`], warnings };
  }
  const parsed = SchoolFile.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors.push(`${path}: ${issue.path.join(".") || "file"}: ${issue.message}`);
    return { school: null, errors, warnings };
  }
  const file = parsed.data;
  const ids = new Set<string>();
  const verified = file.questions.filter((q) => q.status === "verified");
  if (verified.length && !(file.checks.pass1 && file.checks.pass2))
    errors.push(`${path}: verified questions need two recorded checks, pass1 and pass2`);
  for (const q of file.questions) {
    if (ids.has(q.id)) errors.push(`${q.id}: question id used twice`);
    ids.add(q.id);
    if (q.status === "verified" && JSON.stringify(q).includes("TODO-VERIFY")) errors.push(`${q.id}: still has a TODO-VERIFY`);
    if (/https?:|www\.|@/.test(q.prompt + q.choices.map((c) => c.text + c.explanation).join(" ")))
      errors.push(`${q.id}: no links or emails in the question. Put them in sources`);
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const q of file.questions)
    if (q.until && q.until < today) warnings.push(`${q.id}: past its until date (${q.until}), so it's no longer asked. Check it again`);

  const bank = checkBank(
    verified.map((q) => ({ ...q, kind: "mcq" as const, topic: SCHOOL_TOPIC, difficulty: 2 as const })),
    [],
    0,
  );
  errors.push(...bank.problems.map((m) => `${path}: ${m}`));
  warnings.push(...bank.hints.map((m) => `${path}: ${m}`));

  return {
    school: {
      name: file.name,
      questions: file.questions.map((q) => ({
        id: q.id,
        kind: "mcq",
        topicId: SCHOOL_TOPIC,
        prompt: q.prompt,
        choices: q.choices,
        answer: q.answer,
        difficulty: 2,
        sources: q.sources,
        status: q.status,
        ...(q.until && { until: q.until }),
      })),
    },
    errors,
    warnings,
  };
}
