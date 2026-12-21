import { compile } from "../lib/content/compile";
import { compileSchool } from "../lib/content/school";

const { courses, errors, warnings } = compile(
  [
    { dir: "content/courses", isFixture: false },
    { dir: "content/_fixtures", isFixture: true },
  ],
  "public",
);
const school = compileSchool("content/school.yaml");
errors.push(...school.errors);
warnings.push(...school.warnings);
const count = (status: string) => {
  const units = courses.filter((c) => !c.isFixture).flatMap((c) => c.units);
  const is = (x: { status: string }) => x.status === status;
  return {
    courses: courses.filter((c) => !c.isFixture && is(c)).length,
    units: units.filter(is).length,
    topics: units.flatMap((u) => u.topics).filter(is).length,
    terms: units.filter(is).flatMap((u) => u.terms).length,
    questions: units.flatMap((u) => u.questions).filter(is).length,
  };
};
console.log("Real content (the sample course is checked too, but not counted):");
console.table({ verified: count("verified"), review: count("review"), draft: count("draft") });
const asked = school.school?.questions ?? [];
console.log(
  `School questions: ${asked.filter((q) => q.status === "verified").length} verified of ${asked.length}.`,
);
for (const w of warnings) console.warn(`warning  ${w}`);
for (const e of errors) console.error(`error    ${e}`);
if (errors.length) {
  console.error(`\n${errors.length} problem${errors.length === 1 ? "" : "s"} to fix.`);
  process.exit(1);
}
console.log("Content check passed.");
