// The site moving to a new address. A visit to the old one goes to the new one, and nobody is signed out on the way.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { movingTo } from "@/lib/move";
import { proxy } from "@/proxy";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const COOKIE = "sb-project-auth-token";

function visit(
  url: string,
  init: { signedIn?: boolean; headers?: Record<string, string>; method?: string } = {},
) {
  const exp = Math.floor(Date.now() / 1000) + 1800;
  const claims = { sub: "1", email: "a@bcp.org", exp, iat: exp - 1800 };
  const token = [b64({ alg: "HS256", typ: "JWT" }), b64(claims), b64("x")].join(".");
  const session = {
    access_token: token,
    refresh_token: "r1",
    expires_at: exp,
    token_type: "bearer",
    user: { id: "1" },
  };
  const cookie: Record<string, string> = init.signedIn ? { cookie: `${COOKIE}=base64-${b64(session)}` } : {};
  return proxy(
    new NextRequest(url, { method: init.method ?? "GET", headers: { ...cookie, ...init.headers } }),
  );
}
const shown = (r: Response) => ({
  status: r.status,
  to: r.headers.get("location") ?? r.headers.get("x-middleware-rewrite"),
});

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.test");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "key");
  vi.stubEnv("SITE_URL", "https://new.test");
  vi.stubEnv("MOVED_FROM", "old.test, also-old.test");
  // Supabase checks an HS256 token by asking for the user.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ id: "1", email: "a@bcp.org", aud: "authenticated" })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("movingTo", () => {
  it("knows only the old addresses", () => {
    expect(movingTo("old.test")?.origin).toBe("https://new.test");
    expect(movingTo("ALSO-OLD.test")?.origin).toBe("https://new.test");
    expect(movingTo("new.test")).toBeNull();
    expect(movingTo("preview-123.test")).toBeNull();
    expect(movingTo(null)).toBeNull();
  });
  it("does nothing until both addresses are set", () => {
    vi.stubEnv("MOVED_FROM", "");
    expect(movingTo("old.test")).toBeNull();
    vi.stubEnv("MOVED_FROM", "old.test");
    vi.stubEnv("SITE_URL", "");
    expect(movingTo("old.test")).toBeNull();
  });
  it("never sends the new address to itself", () => {
    vi.stubEnv("MOVED_FROM", "new.test");
    expect(movingTo("new.test")).toBeNull();
  });
});

describe("a visit to an old address", () => {
  it("sends a signed-out visitor to the same page at the new address", async () => {
    expect(shown(await visit("https://old.test/courses/apush?tab=learn"))).toEqual({
      status: 307,
      to: "https://new.test/courses/apush?tab=learn",
    });
  });
  it("hands a signed-in student over instead of signing them out", async () => {
    expect(shown(await visit("https://old.test/settings", { signedIn: true }))).toEqual({
      status: 200,
      to: "https://old.test/move/start",
    });
  });
  it("still answers saves, API calls, and in-page navigation there", async () => {
    const save = await visit("https://old.test/settings", {
      signedIn: true,
      method: "POST",
      headers: { "next-action": "abc" },
    });
    expect(shown(save).to).toBeNull();
    expect(shown(await visit("https://old.test/api/heartbeat", { signedIn: true })).to).toBeNull();
    expect(
      shown(await visit("https://old.test/settings", { signedIn: true, headers: { rsc: "1" } })).to,
    ).toBeNull();
  });
  it("can move again, from every old address, without sending anyone in a circle", async () => {
    vi.stubEnv("SITE_URL", "https://old.test");
    vi.stubEnv("MOVED_FROM", "new.test");
    expect(shown(await visit("https://new.test/settings"))).toEqual({
      status: 307,
      to: "https://old.test/settings",
    });
    expect(shown(await visit("https://old.test/settings", { signedIn: true })).to).toBeNull();
    vi.stubEnv("SITE_URL", "https://third.test");
    vi.stubEnv("MOVED_FROM", "old.test,new.test");
    expect(shown(await visit("https://new.test/")).to).toBe("https://third.test/");
    expect(shown(await visit("https://old.test/")).to).toBe("https://third.test/");
  });
  it("changes nothing at the new address or a preview", async () => {
    expect(shown(await visit("https://new.test/settings", { signedIn: true })).to).toBeNull();
    expect(shown(await visit("https://preview-123.test/")).to).toBeNull();
  });
  it("lets a signed-out visitor open the hand-over at the new address", async () => {
    expect(shown(await visit("https://new.test/move/finish?key=abc&next=%2F")).to).toBeNull();
  });
});
