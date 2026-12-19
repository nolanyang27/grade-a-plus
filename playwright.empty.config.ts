// The site with no courses. Run it with `pnpm test:empty`, which makes the build this needs.
import { defineConfig } from "@playwright/test";
import main from "./playwright.config";

const site = process.env.EMPTY_SITE;
if (!site) throw new Error("Run `pnpm test:empty` instead.");
const baseURL = `http://localhost:${process.env.PORT}`;

export default defineConfig({
  ...main,
  testDir: "tests/empty",
  outputDir: "test-results-empty",
  use: { ...main.use, baseURL },
  webServer: {
    command: "pnpm start",
    cwd: site,
    url: `${baseURL}/sign-in`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
