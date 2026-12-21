// The school questions with their answers, read from what the build produced.
import { readFileSync } from "node:fs";
import type { School } from "@/lib/content/school";

const file = readFileSync("generated/school.ts", "utf8");
export default JSON.parse(JSON.parse(/JSON\.parse\((".*")\);/.exec(file)![1]!)) as School;
