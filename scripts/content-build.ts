// Writes generated/: one module per course, the school questions, plus an index. Only server code may import it.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { compile, filterCourse } from "../lib/content/compile";
import { compileSchool } from "../lib/content/school";
import type { Status } from "../lib/content/types";

if (existsSync(".env.local") && !process.env.VERCEL) process.loadEnvFile(".env.local");
// The sample course can never reach a deployment, whatever the settings say.
const fixtures = process.env.CONTENT_FIXTURES === "1" && !process.env.VERCEL;
const allowed: Status[] =
  process.env.CONTENT_DRAFTS === "1" && !process.env.VERCEL
    ? ["draft", "review", "verified"]
    : ["review", "verified"];

const { courses, errors } = compile(
  [
    { dir: "content/courses", isFixture: false },
    ...(fixtures ? [{ dir: "content/_fixtures", isFixture: true }] : []),
  ],
  "public",
);
const school = compileSchool("content/school.yaml");
errors.push(...school.errors);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
const kept = courses.flatMap((c) => filterCourse(c, allowed) ?? []);
rmSync("public/content/sample-course", { recursive: true, force: true });
if (fixtures) cpSync("content/_fixtures/_public", "public", { recursive: true });

// Course pictures are often shown under 100px wide, so smaller copies let phones skip most of the download. The browser
// picks the copy that fits; the original stays for big screens.
const SIZED = "public/content/_sized";
const WIDTHS = [256, 480, 720];
rmSync(SIZED, { recursive: true, force: true });
mkdirSync(SIZED, { recursive: true });
for (const c of kept) {
  if (!c.image) continue;
  const file = `public/content/${c.image}`;
  const { width = 0 } = await sharp(file).metadata();
  const copies = await Promise.all(
    WIDTHS.filter((w) => w < width).map(async (w) => {
      await sharp(file).resize(w).webp({ quality: 85 }).toFile(`${SIZED}/${c.id}-${w}.webp`);
      return `/content/_sized/${c.id}-${w}.webp ${w}w`;
    }),
  );
  c.imageSet = [...copies, `/content/${c.image} ${width}w`].join(", ");
}
rmSync("generated", { recursive: true, force: true });
mkdirSync("generated");
for (const c of kept)
  writeFileSync(
    `generated/${c.id}.ts`,
    `import "server-only";\nconst data: unknown = JSON.parse(${JSON.stringify(JSON.stringify(c))});\nexport default data;\n`,
  );
writeFileSync(
  "generated/index.ts",
  `import "server-only";\nexport const loaders: Record<string, () => Promise<{ default: unknown }>> = {\n${kept
    .map((c) => `  ${JSON.stringify(c.id)}: () => import("./${c.id}"),`)
    .join("\n")}\n};\n`,
);
// Always written, so the server can import it even when there are no school questions.
const asked = school.school && {
  ...school.school,
  questions: school.school.questions.filter((q) => allowed.includes(q.status)),
};
writeFileSync(
  "generated/school.ts",
  `import "server-only";\nconst data: unknown = JSON.parse(${JSON.stringify(JSON.stringify(asked))});\nexport default data;\n`,
);
console.log(
  `Built ${kept.length} course${kept.length === 1 ? "" : "s"}${fixtures ? " (sample course included)" : ""}.`,
);
