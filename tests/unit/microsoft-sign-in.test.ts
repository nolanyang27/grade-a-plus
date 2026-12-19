import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/auth/microsoft/route";

// The local database has Microsoft switched off, so a browser test can't see where these links lead.
const jar = vi.hoisted(() => ({ getAll: () => [], set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/rate-limit", () => ({ allow: async () => true, clientIp: async () => "203.0.113.9" }));
vi.mock("@/lib/env", () => ({
  env: () => ({
    SUPABASE_URL: "https://database.example",
    SUPABASE_PUBLISHABLE_KEY: "a-made-up-publishable-key",
    ALLOWED_EMAIL_DOMAIN: "bcp.org",
  }),
}));

const supabase = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", supabase);
const settings = (azure: boolean) => Response.json({ external: { azure } });
const start = async (query = "") => {
  const answer = await GET(new NextRequest(`https://site.example/auth/microsoft${query}`));
  return new URL(answer.headers.get("location")!);
};
beforeEach(() => {
  vi.clearAllMocks();
  supabase.mockImplementation(async () => settings(true));
});

it.each([
  ["?next=%2Fc%2Fsample-course%3Ffrom%3Dlink", "/c/sample-course?from=link", null],
  ["?next=%2F&switch=1", "/", "select_account"],
  ["?next=%2F%2Fevil.example", "/", null],
  ["", "/", null],
])("%s goes to the school's Microsoft sign-in and comes back to %s", async (query, back, prompt) => {
  const url = await start(query);
  expect(url.origin + url.pathname).toBe("https://database.example/auth/v1/authorize");
  const q = url.searchParams;
  expect(q.get("provider")).toBe("azure");
  expect(q.get("scopes")).toBe("email");
  expect(q.get("domain_hint")).toBe("bcp.org");
  expect(q.get("prompt")).toBe(prompt);
  expect(q.get("code_challenge_method")).toBe("s256");
  expect(q.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  const to = new URL(q.get("redirect_to")!);
  expect(to.origin + to.pathname).toBe("https://site.example/auth/callback");
  expect(to.searchParams.get("next")).toBe(back);
  const verifier = jar.set.mock.calls.find(([name]) => /code-verifier/.test(name));
  expect(verifier?.[2]).toMatchObject({ httpOnly: true });
});

it("says sign-in isn't open while Microsoft is off", async () => {
  supabase.mockImplementation(async () => settings(false));
  expect((await start()).toString()).toBe("https://site.example/sign-in?error=closed");
});

it.each([
  ["can't be reached", async () => Promise.reject(new Error("down"))],
  ["answers with an error", async () => new Response("busy", { status: 503 })],
  ["sends something that isn't settings", async () => new Response("<html>")],
])("still lets a student try when Supabase %s", async (_, answer) => {
  supabase.mockImplementation(answer);
  expect((await start()).pathname).toBe("/auth/v1/authorize");
});
