// Runs this checkout's production build for a measurement. Needs `pnpm build` first.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { availableParallelism, loadavg } from "node:os";

const port = execFileSync("sh", ["scripts/port.sh"]).toString().trim();
export const ORIGIN = `http://localhost:${port}`;

/** How busy this computer is. Times measured on a busy one don't say much. */
export const busy = () =>
  `${loadavg()
    .map((n) => n.toFixed(1))
    .join(" / ")} over 1, 5, and 15 minutes, on ${availableParallelism()} cores`;

const answers = () =>
  fetch(`${ORIGIN}/sign-in`).then(
    (r) => r.ok,
    () => false,
  );

export async function startSite(env: Record<string, string> = {}): Promise<() => void> {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Run `pnpm build` first.");
  if (await answers()) throw new Error(`Something is already running at ${ORIGIN}. Stop it first.`);
  const site = spawn("node_modules/.bin/next", ["start", "-p", port], {
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit"],
  });
  // Covers a crash in the middle of a measurement.
  process.once("exit", () => site.kill());
  for (let tries = 0; !(await answers()); tries++) {
    if (tries > 100 || site.exitCode !== null) throw new Error("The site didn't start.");
    await new Promise((r) => setTimeout(r, 200));
  }
  return () => void site.kill();
}

export type DatabaseCall = { name: string; start: number; end: number };

/** Sits between the site and the local database and writes down every call. `delay` adds that many ms to each one. */
export async function watchDatabase(target: string, delay = 0) {
  const calls: DatabaseCall[] = [];
  const to = new URL(target);
  const server = createServer((req, res) => {
    const call = { name: `${req.method} ${new URL(req.url!, target).pathname}`, start: Date.now(), end: 0 };
    calls.push(call);
    setTimeout(() => {
      const onward = request(
        { host: to.hostname, port: to.port, method: req.method, path: req.url, headers: req.headers },
        (reply) => {
          res.writeHead(reply.statusCode!, reply.headers);
          reply.pipe(res);
          reply.on("end", () => (call.end = Date.now()));
        },
      );
      onward.on("error", () => res.writeHead(502).end());
      req.pipe(onward);
    }, delay);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => void server.close(),
  };
}

/** How many calls had to wait for an earlier one. Calls made at the same time count as one step. */
export function steps(calls: DatabaseCall[]): number {
  let count = 0;
  let free = -Infinity;
  for (const c of [...calls].sort((a, b) => a.end - b.end))
    if (c.start >= free) {
      count++;
      free = c.end;
    }
  return count;
}

export const percentile = (values: number[], p: number) =>
  [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil((p / 100) * values.length) - 1)]!;
