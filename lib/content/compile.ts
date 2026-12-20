// Reads content files, checks every rule, and returns the data the site runs on. Used by content:check and content:build.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { parse as parseYaml } from "yaml";
import type { z } from "zod";
import { checkBank } from "./bank";
import { imageSize } from "./image-size";
import { mathml, parseMdx, rich } from "./mdx";
import { CardFile, CheatSheetFile, CourseFile, ExamDatesFile, QuestionFile, TermFile, TopicFile, UnitFile } from "./schema";
import type { Course, Question, Rich, Status, Topic, Unit } from "./types";

export type Report = { courses: Course[]; errors: string[]; warnings: string[] };

/** "1850", "1850-09-18", "Sept 1850", "c. 1200", "300 BCE" → a sortable year. */
export function parseYear(date: string): number | null {
  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  if (iso) return +iso[1]! + (+iso[2]! - 1) / 12 + (+(iso[3] ?? 1) - 1) / 372;
  const m = /(\d{1,5})\s*(BCE|BC|CE|AD)?\s*$/i.exec(date.trim());
  if (!m) return null;
  return /^bc/i.test(m[2] ?? "") ? -m[1]! : +m[1]!;
}

export function compile(roots: { dir: string; isFixture: boolean }[], publicDir: string): Report {
  const errors: string[] = [];
  const warnings: string[] = [];
  const courses: Course[] = [];
  const questionIds = new Set<string>();
  const courseIds = new Set<string>();

  const figureSize = (src: string) => {
    if (!/^\/content\/[\w./-]+\.(png|jpe?g|webp|avif)$/.test(src) || src.includes("..")) return null;
    const file = [publicDir, ...roots.filter((r) => r.isFixture).map((r) => join(r.dir, "_public"))].map((d) => join(d, src)).find(existsSync);
    return file ? imageSize(readFileSync(file)) : null;
  };

  function load<T extends z.ZodType>(schema: T, data: unknown, where: string): z.infer<T> | null {
    const result = schema.safeParse(data);
    if (result.success) return result.data;
    for (const issue of result.error.issues) errors.push(`${where}: ${issue.path.join(".") || "file"}: ${issue.message}`);
    return null;
  }
  function read(path: string, name: string): string | null {
    if (!existsSync(path)) return null;
    const text = readFileSync(path, "utf8");
    if (/(^|[^\w])resources\//.test(text)) errors.push(`${name}: mentions resources/. Source files are never published; cite them by name`);
    return text;
  }
  function yaml(path: string, name: string): unknown {
    const text = read(path, name);
    if (text === null) return undefined;
    try {
      return parseYaml(text);
    } catch (error) {
      errors.push(`${name}: ${(error as Error).message.split("\n")[0]}`);
      return undefined;
    }
  }
  const attempt = <T,>(where: string, fn: () => T, fallback: T): T => {
    try {
      return fn();
    } catch (error) {
      errors.push(`${where}: ${(error as Error).message}`);
      return fallback;
    }
  };
  const math = (where: string, text: string) => attempt<Rich>(where, () => rich(text), text);
  const todo = (text: string) => text.includes("TODO-VERIFY");

  for (const { dir, isFixture } of roots) {
    if (!existsSync(dir)) continue;
    const examPath = join(dir, "exam-dates.yaml");
    const exams = existsSync(examPath) ? load(ExamDatesFile, yaml(examPath, "exam-dates.yaml"), "exam-dates.yaml")?.exams : {};
    for (const folder of readdirSync(dir, { withFileTypes: true })) {
      if (!folder.isDirectory() || folder.name.startsWith("_")) continue;
      const at = (...path: string[]) => join(dir, folder.name, ...path);
      const label = (path: string) => relative(join(dir, ".."), path);
      const raw = yaml(at("course.yaml"), label(at("course.yaml")));
      if (raw === undefined) {
        errors.push(`${label(at("course.yaml"))}: missing or unreadable`);
        continue;
      }
      const c = load(CourseFile, raw, label(at("course.yaml")));
      if (!c) continue;
      if (c.id !== folder.name) errors.push(`${c.id}: the id must match its folder name, ${folder.name}`);
      if (courseIds.has(c.id)) errors.push(`${c.id}: course id used twice`);
      courseIds.add(c.id);
      const exam = c.exam !== undefined && exams && Object.hasOwn(exams, c.exam) ? exams[c.exam] : undefined;
      // When the dates file itself is broken, that error is enough.
      if (c.exam && exams && !exam) errors.push(`${c.id}: exam "${c.exam}" isn't in exam-dates.yaml. Copy its name exactly, or leave "exam" out`);
      if (c.exam && c.level !== "AP") errors.push(`${c.id}: only AP courses have an exam date`);
      if (c.image && !figureSize(`/content/${c.image}`)) errors.push(`${c.id}: image must exist under public/content/`);
      const units: Unit[] = [];

      // A file nobody lists would be skipped without a word, so say so.
      const unlisted = (path: string, listed: string[], ending: string, where: string) => {
        for (const entry of existsSync(path) ? readdirSync(path) : []) {
          const id = entry.endsWith(ending) ? entry.slice(0, entry.length - ending.length) : entry;
          if (!entry.startsWith(".") && !listed.includes(id)) errors.push(`${label(join(path, entry))}: not listed in ${where}, so students would never see it`);
        }
      };
      unlisted(at("units"), c.units, "", "course.yaml");

      for (const unitSlug of c.units) {
        const unitDir = at("units", unitSlug);
        const name = label(unitDir);
        const rawUnit = yaml(join(unitDir, "unit.yaml"), `${name}/unit.yaml`);
        if (rawUnit === undefined) {
          errors.push(`${name}/unit.yaml: missing or unreadable`);
          continue;
        }
        const u = load(UnitFile, rawUnit, `${name}/unit.yaml`);
        if (!u) continue;
        if (u.id !== unitSlug) errors.push(`${name}: unit id must be ${unitSlug}`);
        const unitId = `${c.id}.${u.id}`;
        const full = (topic: string) => `${unitId}.${topic}`;
        const knownTopic = (topic: string, where: string) => {
          if (!u.topics.includes(topic)) errors.push(`${where}: topic "${topic}" isn't in this unit`);
          return full(topic);
        };

        // Terms first, so topics can refer to them.
        const list = <T extends z.ZodType>(schema: T, file: string): z.infer<T>[] => {
          const data = yaml(join(unitDir, file), `${name}/${file}`);
          if (data === undefined || data === null) return [];
          if (!Array.isArray(data)) {
            errors.push(`${name}/${file}: must be a list`);
            return [];
          }
          const seen = new Set<string>();
          return data.flatMap((item, i) => {
            const parsed = load(schema, item, `${name}/${file}[${(item as { id?: string })?.id ?? i}]`) as { id: string } | null;
            if (!parsed) return [];
            if (seen.has(parsed.id)) errors.push(`${name}/${file}: id "${parsed.id}" used twice`);
            seen.add(parsed.id);
            return [parsed as z.infer<T>];
          });
        };
        const terms = list(TermFile, "terms.yaml");
        const cards = list(CardFile, "cards.yaml");
        const questions = [...list(QuestionFile, "questions.yaml"), ...list(QuestionFile, "frq.yaml")];
        const rawSheet = yaml(join(unitDir, "cheatsheet.yaml"), `${name}/cheatsheet.yaml`);
        const sheet = rawSheet === undefined ? null : load(CheatSheetFile, rawSheet, `${name}/cheatsheet.yaml`);
        if (sheet?.status === "verified" && !(sheet.checks.pass1 && sheet.checks.pass2 && !todo(JSON.stringify(sheet)))) errors.push(`${name}/cheatsheet.yaml: verified needs pass1, pass2, and no TODO-VERIFY`);
        const termIds = new Set(terms.map((t) => t.id));

        const topics: Topic[] = [];
        unlisted(join(unitDir, "topics"), u.topics, ".mdx", "unit.yaml");
        for (const topicSlug of u.topics) {
          const path = join(unitDir, "topics", `${topicSlug}.mdx`);
          const where = `${name}/topics/${basename(path)}`;
          const text = read(path, where);
          const parts = text === null ? null : /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
          if (!parts) {
            errors.push(`${where}: ${text === null ? "missing" : "needs frontmatter between --- lines"}`);
            continue;
          }
          let front: unknown;
          try {
            front = parseYaml(parts[1]!);
          } catch (error) {
            errors.push(`${where}: ${(error as Error).message.split("\n")[0]}`);
            continue;
          }
          const t = load(TopicFile, front, where);
          if (!t) continue;
          if (t.id !== topicSlug) errors.push(`${where}: topic id must be ${topicSlug}`);
          const mdx = parseMdx(parts[2]!, figureSize);
          // Attributes like q="..." accept \( \). The notes themselves would print it as plain text.
          if (/(?<!\\)\\[()[\]]/.test(parts[2]!.replace(/="[^"]*"/g, ""))) errors.push(`${where}: write math between dollar signs, $x$ or $$x$$, not \\( \\) or \\[ \\]`);
          // The notes accept these, so it's an easy slip. Here they'd show up as typed.
          if (/\*\*|<\/?[a-z]/i.test((t.points ?? []).join("\n"))) errors.push(`${where}: points are plain text and math, without bold or components`);
          errors.push(...mdx.errors.map((e) => `${where}: ${e}`));
          for (const id of mdx.refs.terms) if (!termIds.has(id)) errors.push(`${where}: <Term id="${id}"> isn't in terms.yaml`);
          for (const n of mdx.refs.cites) if (n > t.sources.length) errors.push(`${where}: <Cite n="${n}"> but there are ${t.sources.length} sources`);
          for (const title of mdx.refs.uncited) (t.status === "verified" ? errors : warnings).push(`${where}: <Chart title="${title}"> doesn't say where its numbers come from. Add <Cite n="1" /> inside it`);
          if (t.status === "verified") {
            const { pass1, pass2, pass3 } = t.checks; // pass3 is optional.
            if (!pass1 || !pass2) errors.push(`${where}: verified needs both checks recorded`);
            else if (pass2.at < pass1.at || (pass3 && pass3.at < pass2.at)) errors.push(`${where}: the checks must be in date order`);
            if (todo(text!)) errors.push(`${where}: still has a TODO-VERIFY`);
            if (!t.sources.length) errors.push(`${where}: verified needs at least one source`);
          }
          topics.push({ ...t, points: t.points?.map((p) => math(where, p)), id: full(topicSlug), slug: topicSlug, body: mdx.body, plain: mdx.plain });
        }
        const topicStatus = new Map(topics.map((t) => [t.slug, t.status]));
        const needsProof = (item: { topic: string; sources: unknown[] }, where: string, status?: Status) => {
          if ((status ?? topicStatus.get(item.topic)) !== "verified") return;
          if (topicStatus.get(item.topic) !== "verified") errors.push(`${where}: can't be verified before its topic is`);
          if (!item.sources.length) errors.push(`${where}: verified needs at least one source`);
          if (todo(JSON.stringify(item))) errors.push(`${where}: still has a TODO-VERIFY`);
        };
        if (u.status === "verified" && (todo(JSON.stringify(u)) || !u.sources.length)) errors.push(`${name}/unit.yaml: verified needs sources and no TODO-VERIFY`);
        for (const t of terms) needsProof(t, `${name}/terms.yaml[${t.id}]`);
        for (const card of cards) needsProof(card, `${name}/cards.yaml[${card.id}]`);

        const built: Question[] = questions.map((q) => {
          const where = `${name}/${q.id}`;
          if (questionIds.has(q.id)) errors.push(`${q.id}: question id used twice`);
          questionIds.add(q.id);
          if (!q.id.startsWith(`${unitId}.`)) errors.push(`${q.id}: must start with ${unitId}.`);
          needsProof(q, where, q.status);
          if (q.stimulus?.type === "image" && !figureSize(q.stimulus.content)) errors.push(`${where}: image must exist under public/content/`);
          for (const id of q.terms ?? []) if (!termIds.has(id)) errors.push(`${where}: terms: "${id}" isn't in terms.yaml`);
          const { topic, prompt, choices, explanation, rubric, terms: _terms, ...rest } = q;
          return {
            ...rest,
            topicId: knownTopic(topic, where),
            prompt: math(where, prompt),
            choices: choices?.map((x) => ({ id: x.id, text: math(where, x.text), explanation: math(where, x.explanation) })),
            explanation: explanation && math(where, explanation),
            rubric: rubric?.map((r) => ({ point: math(where, r.point) })),
          };
        });

        // Verified AP and Honors units must meet the bar. Everything else gets the same news as warnings.
        const strict = c.level !== "CP" && u.status === "verified";
        const bank = checkBank(
          strict ? questions.filter((q) => q.status === "verified") : questions,
          strict ? terms.filter((t) => topicStatus.get(t.topic) === "verified") : questions.length ? terms : [],
          cards.length,
        );
        (strict ? errors : warnings).push(...bank.problems.map((m) => `${name}: ${m}`));
        warnings.push(...bank.hints.map((m) => `${name}: ${m}`));

        if (u.timeline?.length && !u.years) errors.push(`${name}/unit.yaml: a timeline needs "years: [first, last]"`);
        const timeline = (u.timeline ?? []).map((e) => {
          const sort = parseYear(e.date);
          if (sort === null) errors.push(`${name}: timeline date "${e.date}" can't be read`);
          else if (u.years && (Math.floor(sort) < u.years[0] || Math.floor(sort) > u.years[1])) errors.push(`${name}: "${e.label}" (${e.date}) is outside ${u.years.join("–")}`);
          return { id: e.id, date: e.date, label: e.label, topicId: knownTopic(e.topic, `${name} timeline`), sort: sort ?? 0 };
        });
        for (const group of u.categories ?? [])
          for (const item of group.items) if (!group.buckets.includes(item.bucket)) errors.push(`${name}: "${item.text}" is in unknown category "${item.bucket}"`);

        const { topics: _topics, ...meta } = u;
        units.push({
          ...meta,
          id: unitId,
          slug: u.id,
          courseId: c.id,
          bigPicture: u.bigPicture.map((s) => ({ title: s.title, body: math(`${name}/unit.yaml`, s.body) })),
          topics,
          terms: terms.map((t) => ({
            id: `${unitId}.${t.id}`, slug: t.id, term: t.term, definition: math(`${name}/terms.yaml[${t.id}]`, t.definition), whyItMatters: math(`${name}/terms.yaml[${t.id}]`, t.whyItMatters),
            topicId: knownTopic(t.topic, `${name}/terms.yaml[${t.id}]`), mustKnow: t.mustKnow, kind: t.kind, aliases: t.aliases ?? [],
          })),
          cards: [
            ...terms.map((t) => ({ id: `${unitId}.term.${t.id}`, front: t.term, back: math(`${name}/terms.yaml[${t.id}]`, t.definition), topicId: full(t.topic), mustKnow: t.mustKnow, isTerm: true })),
            ...cards.map((x) => ({
              id: `${unitId}.card.${x.id}`, front: math(x.id, x.front), back: math(x.id, x.back),
              topicId: knownTopic(x.topic, `${name}/cards.yaml[${x.id}]`), mustKnow: x.mustKnow, isTerm: false,
            })),
          ],
          questions: built,
          cheatSheet: sheet
            ? {
                rows: sheet.rows,
                columns: sheet.columns,
                status: sheet.status,
                thesis: math(`${name}/cheatsheet.yaml`, sheet.thesis),
                changes: sheet.changes.map((row) => row.map((cell) => math(`${name}/cheatsheet.yaml`, cell)) as [Rich, Rich, Rich]),
                sections: sheet.sections.map((s) => ({ title: s.title, points: s.points.map((p) => math(`${name}/cheatsheet.yaml`, p)) })),
              }
            : undefined,
          timeline: timeline.sort((a, b) => a.sort - b.sort),
          processes: (u.processes ?? []).map((p) => ({ id: p.id, title: p.title, steps: p.steps, topicId: knownTopic(p.topic, `${name} processes`) })),
          formulas: (u.formulas ?? []).map((f) => ({
            id: f.id, name: f.name, note: f.note && math(`${name} formula ${f.id}`, f.note), topicId: knownTopic(f.topic, `${name} formulas`), html: attempt(`${name} formula ${f.id}`, () => mathml(f.tex, true), ""),
          })),
        });
      }
      courses.push({ ...c, exam, units, isFixture });
    }
  }
  return { courses, errors, warnings };
}

export { filterCourse } from "./compile-filter";
