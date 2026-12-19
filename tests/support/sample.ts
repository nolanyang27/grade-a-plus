// The sample course with its answers, read from what the build produced.
import { readFileSync } from "node:fs";
import type { Course } from "@/lib/content/types";

const file = readFileSync("generated/sample-course.ts", "utf8");
export default JSON.parse(JSON.parse(/JSON\.parse\((".*")\);/.exec(file)![1]!)) as Course;
