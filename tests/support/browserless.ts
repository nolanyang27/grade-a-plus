// Sends the requests a browser would send, without a browser, so a test can send hundreds at once.
import { readFileSync } from "node:fs";
import { createServerClient } from "@supabase/ssr";
// Importing this loads .env.local and stops the test if the database isn't the local one.
import "./local";
import type { TestUser } from "./local";

const site = process.env.SITE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(URL.canParse(site) ? new URL(site).hostname : "")) {
  throw new Error("These tests flood the site with requests, so SITE_URL has to be a local address.");
}
export const SITE = new URL(site).origin;

/** The cookies the server would set for this student. */
export async function cookiesFor(user: TestUser): Promise<string> {
  const { data } = await user.client.auth.getSession();
  const jar: string[] = [];
  const writer = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => [],
      setAll: (list) => void jar.push(...list.map((c) => `${c.name}=${c.value}`)),
    },
  });
  await writer.auth.setSession({
    access_token: data.session!.access_token,
    refresh_token: data.session!.refresh_token,
  });
  return jar.join("; ");
}

let actions: Map<string, string> | undefined;
/** Server Actions by name, with the id the last build gave each one. */
export function actionIds(): Map<string, string> {
  if (actions) return actions;
  const { node } = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as {
    node: Record<string, { exportedName: string }>;
  };
  return (actions = new Map(Object.entries(node).map(([id, a]) => [a.exportedName, id])));
}

/** A Mac drops new connections when more than 128 are waiting, so the rest of a bigger burst follows right behind. */
const TOGETHER = 100;
const waiting: (() => void)[] = [];
let open = 0;

export type Sent = { status: number; headers: Headers; text: string };
export async function send(path: string, init: RequestInit & { duplex?: "half" } = {}): Promise<Sent> {
  if (open >= TOGETHER) await new Promise<void>((go) => waiting.push(go));
  else open++;
  try {
    const response = await fetch(SITE + path, { redirect: "manual", ...init });
    return { status: response.status, headers: response.headers, text: await response.text() };
  } finally {
    // Hands its place straight to the next one in line.
    const next = waiting.shift();
    if (next) next();
    else open--;
  }
}

type From = { cookie?: string; ip?: string };
/** Sends a Server Action request with any body at all, broken ones included. */
export async function post(
  path: string,
  action: string,
  body: BodyInit,
  { cookie = "", ip }: From = {},
  type = "text/plain;charset=UTF-8",
): Promise<Sent> {
  const id = actionIds().get(action);
  if (!id) throw new Error(`The last build has no Server Action named ${action}. Run pnpm build.`);
  const headers: Record<string, string> = { accept: "text/x-component", "next-action": id, origin: SITE };
  if (cookie) headers.cookie = cookie;
  if (ip) headers["x-real-ip"] = ip;
  // fetch sets the type for form data itself, because it includes the boundary.
  if (!(body instanceof FormData)) headers["content-type"] = type;
  return send(path, { method: "POST", headers, body });
}

export type Reply = { error?: string; redirect?: string } & Record<string, unknown>;
/** What an action returned. The first line of the response names the line that holds it. */
export function replyIn({ status, headers, text }: Sent): Reply {
  const redirect = headers.get("x-action-redirect");
  if (redirect) return { redirect };
  const line = /^0:\{"a":"\$@(\w+)"/m.exec(text)?.[1];
  const value = line && new RegExp(`(?:^|\\n)${line}:([{["].*)`).exec(text)?.[1];
  if (status !== 200 || !value) throw new Error(`The action answered ${status}: ${text.slice(0, 200)}`);
  return JSON.parse(value) as Reply;
}

/** Calls a Server Action. A form among `args` goes as form data, the way a submitted form does. */
export const act = async (path: string, name: string, args: unknown[], from: From = {}): Promise<Reply> =>
  replyIn(await sendAct(path, name, args, from));

/** The same, with the whole response, for when the cookies matter. */
export async function sendAct(path: string, name: string, args: unknown[], from: From = {}): Promise<Sent> {
  const form = args.find((a) => a instanceof FormData);
  let body: BodyInit = JSON.stringify(args);
  if (form instanceof FormData) {
    body = new FormData();
    for (const [key, value] of form) body.append(`_1_${key}`, value);
    body.append("0", JSON.stringify(args.map((a) => (a === form ? "$K1" : a))));
  }
  return post(path, name, body, from);
}
