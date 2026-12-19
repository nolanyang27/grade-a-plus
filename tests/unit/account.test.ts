import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "@/app/actions/account";
import { GET as callback } from "@/app/auth/callback/route";
import { POST as heartbeat } from "@/app/api/heartbeat/route";
import { restorePreferences } from "@/lib/preferences";

// What these do when Supabase fails, which the browser tests can't cause.
const fake = vi.hoisted(() => ({
  user: null as null | { id: string; isAdmin: boolean; onboarded: boolean },
  profile: { data: null as unknown, error: null as unknown },
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  jar: { set: vi.fn(), delete: vi.fn() },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => fake.jar, headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ getUser: async () => fake.user }));
vi.mock("@/lib/rate-limit", () => ({ allow: async () => true, isDaily: () => false, clientIp: vi.fn() }));
vi.mock("@/lib/content", () => ({
  getCourse: vi.fn(),
  findUnit: async () => ({ course: { id: "c" }, unit: { id: "c.u1" } }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: fake.rpc, auth: { admin: { deleteUser: fake.deleteUser } } }),
}));
vi.mock("@/lib/env", () => ({
  env: () => ({ ALLOWED_EMAIL_DOMAIN: "bcp.org" }),
  emailCodeEnabled: () => false,
}));
vi.mock("@/lib/supabase/server", () => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => fake.profile };
  const getClaims = async () => ({ data: fake.user && { claims: { sub: fake.user.id } } });
  return { userClient: async () => ({ from: () => query, auth: { signOut: vi.fn(), getClaims } }) };
});

beforeEach(() => {
  vi.clearAllMocks();
  fake.user = { id: "someone", isAdmin: false, onboarded: true };
  fake.profile = { data: null, error: null };
  fake.rpc.mockResolvedValue({ data: null, error: null });
});

describe("deleting an account", () => {
  it("says what is already gone when the last step fails", async () => {
    fake.deleteUser.mockResolvedValue({ error: { message: "down" } });
    expect(await deleteAccount("DELETE")).toEqual({
      error:
        "Your groups, feedback, and reports are deleted, but your account is still here. Try again in a minute to finish.",
    });
    expect(fake.rpc).toHaveBeenCalledWith("prepare_account_deletion", { p_user: "someone" });
  });
});

describe("bringing back a student's theme at sign-in", () => {
  it("clears the last student's when the profile can't be read", async () => {
    fake.profile = { data: null, error: { message: "down" } };
    await restorePreferences("someone");
    expect(fake.jar.delete.mock.calls.flat().sort()).toEqual(["motion", "theme"]);
    expect(fake.jar.set).not.toHaveBeenCalled();
  });
  it("sets cookies that only travel over a secure connection on the live site", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "https://grade-a-plus.example");
    vi.resetModules();
    const live = await import("@/lib/preferences");
    await live.setPreferenceCookies("dark", true);
    expect(fake.jar.set).toHaveBeenCalledTimes(2);
    for (const [, , options] of fake.jar.set.mock.calls)
      expect(options).toMatchObject({ secure: true, httpOnly: true, sameSite: "lax", path: "/" });
    vi.unstubAllEnvs();
  });
});

describe("a heartbeat for an account that was just deleted", () => {
  const beat = (body: object = { unit: "c.u1", tab: "learn", beat: true }) =>
    heartbeat(
      new NextRequest("http://localhost/api/heartbeat", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: JSON.stringify(body),
      }),
    );
  it("counts as signed out, before or during the save", async () => {
    fake.rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "no such student" } });
    expect((await beat()).status).toBe(401);
    fake.user = null;
    expect((await beat()).status).toBe(401);
    expect((await beat({})).status).toBe(401);
  });
  it("still reports any other database error", async () => {
    fake.rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "too slow" } });
    await expect(beat()).rejects.toThrow("57014");
  });
  it("answers a student as before", async () => {
    expect((await beat()).status).toBe(204);
    expect((await beat({})).status).toBe(204);
    fake.user!.onboarded = false;
    expect((await beat()).status).toBe(204);
  });
});

describe("why Microsoft sign-in failed", () => {
  const reason = async (description: string) => {
    const query = new URLSearchParams({ error: "access_denied", error_description: description });
    const answer = await callback(new NextRequest(`http://localhost/auth/callback?${query}`));
    return new URL(answer.headers.get("location")!).searchParams.get("error");
  };
  it.each([
    ["Grade A+ is only for @bcp.org accounts.", "domain"],
    ["AADSTS90094: Administrator consent is required.", "approval"],
    ["AADSTS90095: You need to ask an admin for consent.", "approval"],
    ["AADSTS65001: The user or administrator has not consented to use the application.", "approval"],
    ["AADSTS65004: User declined to consent to access the app.", "declined"],
    // These only mention the words. None of them means the wrong account.
    ["AADSTS50105: sam@bcp.org is not assigned to a role for the application.", "microsoft"],
    ["Signups not allowed for this instance", "microsoft"],
    ["Failed to reach hook within maximum time", "microsoft"],
    ["AADSTS700016: Application was not found in the directory.", "microsoft"],
    ["", "microsoft"],
  ])("%s → %s", async (description, error) => expect(await reason(description)).toBe(error));
});
