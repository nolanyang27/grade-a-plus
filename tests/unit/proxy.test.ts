// What happens to a signed-in student when Supabase is busy or down. Only a clear "no" may sign them out.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const COOKIE = "sb-project-auth-token";

function open(secondsLeft: number, path = "/settings", headers: Record<string, string> = {}) {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  const claims = { sub: "1", email: "a@bcp.org", exp };
  const token = [b64({ alg: "ES256", kid: "k1", typ: "JWT" }), b64(claims), b64("x")].join(".");
  const session = {
    access_token: token,
    refresh_token: "r1",
    expires_at: exp,
    token_type: "bearer",
    user: { id: "1" },
  };
  return proxy(
    new NextRequest(`https://site.test${path}`, {
      method: headers["next-action"] ? "POST" : "GET",
      headers: { cookie: `${COOKIE}=base64-${b64(session)}`, ...headers },
    }),
  );
}
const supabase = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status })),
  );
const shown = (r: Response) => ({
  status: r.status,
  to: r.headers.get("location") ?? r.headers.get("x-middleware-rewrite"),
  cookie: r.headers.get("set-cookie"),
});
const UNAVAILABLE = { status: 503, to: "https://site.test/unavailable", cookie: null };

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.test");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "key");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ["is too busy", 429, { code: "over_request_rate_limit", message: "Request rate limit reached" }],
  ["is refreshing the same session elsewhere", 409, { code: "conflict", message: "Too many at once" }],
  ["refuses our own key", 401, { message: "Invalid API key" }],
  ["is down", 503, { message: "unavailable" }],
])(
  "keeps the session when Supabase %s",
  async (_, status, body) => {
    supabase(status, body);
    expect(shown(await open(-60))).toEqual(UNAVAILABLE);
  },
  15_000,
);

it("keeps a session that hasn't run out when the signing keys can't be read", async () => {
  supabase(503, { message: "unavailable" });
  expect(shown(await open(1800))).toEqual(UNAVAILABLE);
});

it("answers saves and API calls with a plain 503", async () => {
  supabase(429, { code: "over_request_rate_limit", message: "x" });
  const plain = { status: 503, to: null, cookie: null };
  expect(shown(await open(-60, "/settings", { "next-action": "abc" }))).toEqual(plain);
  expect(shown(await open(-60, "/api/export"))).toEqual(plain);
});

it.each(["refresh_token_not_found", "refresh_token_already_used", "session_not_found"])(
  "signs out when Supabase says %s",
  async (code) => {
    supabase(400, { code, message: "x" });
    const r = shown(await open(-60));
    expect(r.status).toBe(307);
    expect(r.to).toBe("https://site.test/sign-in?next=%2Fsettings");
    expect(r.cookie).toContain(`${COOKIE}=; `);
  },
);
