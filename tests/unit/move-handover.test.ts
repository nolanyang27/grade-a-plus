import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET as moveIn } from "@/app/move/finish/route";
import { GET as moveOut } from "@/app/move/start/route";

// Both halves of moving a signed-in student to the new address, with Supabase faked.
const fake = vi.hoisted(() => ({
  session: vi.fn(),
  generateLink: vi.fn(),
  verifyOtp: vi.fn(),
  after: vi.fn(),
  headers: new Map<string, string>(),
}));
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => fake.headers.get(k) ?? null }),
}));
vi.mock("@/lib/auth", () => ({ getSession: fake.session }));
vi.mock("@/lib/known-device", () => ({ rememberDevice: fake.after }));
vi.mock("@/lib/preferences", () => ({ restorePreferences: fake.after }));
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({ auth: { admin: { generateLink: fake.generateLink } } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  userClient: async () => ({ auth: { verifyOtp: fake.verifyOtp } }),
}));

const KEY = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";
const student = { id: "u1", email: "a@bcp.org" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("SITE_URL", "https://new.test");
  vi.stubEnv("MOVED_FROM", "old.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.headers = new Map([
    ["host", "old.test"],
    ["x-address", "/courses/apush?tab=learn"],
  ]);
  fake.session.mockResolvedValue(student);
  fake.generateLink.mockResolvedValue({
    data: { user: { id: "u1" }, properties: { hashed_token: KEY } },
    error: null,
  });
  fake.verifyOtp.mockResolvedValue({ data: { user: student }, error: null });
});

const out = () => moveOut(new NextRequest("https://old.test/move/start"));
const into = (query: string) => moveIn(new NextRequest(`https://new.test/move/finish?${query}`));

it("sends a signed-in student to the new address with a one-time key", async () => {
  const answer = await out();
  expect(answer.status).toBe(303);
  const to = new URL(answer.headers.get("location")!);
  expect(to.origin + to.pathname).toBe("https://new.test/move/finish");
  expect(to.searchParams.get("key")).toBe(KEY);
  expect(to.searchParams.get("next")).toBe("/courses/apush?tab=learn");
  expect(answer.headers.get("cache-control")).toContain("no-store");
  expect(fake.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "a@bcp.org" });
});

it("sends them on without a key when Supabase can't make one", async () => {
  fake.generateLink.mockResolvedValue({ data: {}, error: { message: "x" } });
  expect((await out()).headers.get("location")).toBe("https://new.test/courses/apush?tab=learn");
  fake.generateLink.mockResolvedValue({
    data: { user: { id: "other" }, properties: { hashed_token: KEY } },
    error: null,
  });
  expect((await out()).headers.get("location")).toBe("https://new.test/courses/apush?tab=learn");
});

it("makes no key anywhere but an old address", async () => {
  fake.headers.set("host", "new.test");
  expect((await out()).headers.get("location")).toBe("https://old.test/");
  expect(fake.generateLink).not.toHaveBeenCalled();
});

it("never sends anyone off the site", async () => {
  fake.headers.set("x-address", "//evil.test/x");
  const to = new URL((await out()).headers.get("location")!);
  expect(to.searchParams.get("next")).toBe("/");
  expect((await into(`key=${KEY}&next=//evil.test`)).headers.get("location")).toBe("https://new.test/");
});

it("trades the key for a session at the new address", async () => {
  fake.session.mockResolvedValue(null);
  const answer = await into(`key=${KEY}&next=%2Fsettings`);
  expect(answer.headers.get("location")).toBe("https://new.test/settings");
  expect(fake.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: KEY });
  expect(fake.after).toHaveBeenCalledTimes(2);
});

it("asks them to sign in when the key is used, wrong, or missing", async () => {
  fake.session.mockResolvedValue(null);
  fake.verifyOtp.mockResolvedValue({ data: { user: null }, error: { message: "expired" } });
  const signIn = "https://new.test/sign-in?next=%2Fsettings";
  expect((await into(`key=${KEY}&next=%2Fsettings`)).headers.get("location")).toBe(signIn);
  expect((await into("key=not-a-key&next=%2Fsettings")).headers.get("location")).toBe(signIn);
  expect((await into("next=%2Fsettings")).headers.get("location")).toBe(signIn);
});

it("keeps whoever is already signed in at the new address", async () => {
  expect((await into(`key=${KEY}&next=%2Fsettings`)).headers.get("location")).toBe(
    "https://new.test/settings",
  );
  expect(fake.verifyOtp).not.toHaveBeenCalled();
});
