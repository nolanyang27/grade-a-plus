// Runs this build again with different settings, the way the live site could be set up.
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { expect } from "@playwright/test";

/** A copy that asks for a join code. playwright.config.ts starts it next to the main one, where sign-up is open. */
export const CODE_SITE = `http://localhost:${Number(new URL(process.env.SITE_URL!).port) + 1000}`;

export async function withSettings(settings: Record<string, string>, run: (site: string) => Promise<void>) {
  const port = await new Promise<number>((done) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
  const site = `http://localhost:${port}`;
  const server = spawn("node_modules/.bin/next", ["start", "-p", String(port)], {
    env: { ...process.env, ...settings },
    detached: true,
    stdio: "ignore",
  });
  const status = () =>
    fetch(`${site}/sign-in`).then(
      (r) => r.status,
      () => 0,
    );
  try {
    await expect.poll(status, { timeout: 60_000 }).toBe(200);
    await run(site);
  } finally {
    process.kill(-server.pid!);
  }
}
