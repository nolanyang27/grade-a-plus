import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
// Each worktree has its own port, so several test runs can go at once.
const port = execSync("sh scripts/port.sh").toString().trim();
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "phone",
      use: {
        ...devices["iPhone 13"],
        defaultBrowserType: "chromium",
        browserName: "chromium",
        viewport: { width: 375, height: 812 },
      },
    },
  ],
  // Tests run against a production build: run `pnpm build` first.
  webServer: {
    command: "pnpm start",
    url: `${baseURL}/sign-in`,
    // Never reuse a running server: it could be another worktree's build.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
