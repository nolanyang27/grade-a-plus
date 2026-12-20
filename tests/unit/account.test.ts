import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "@/app/actions/account";
import { POST as heartbeat } from "@/app/api/heartbeat/route";
import { NOT_SAVED, TOO_MANY_TRIES } from "@/lib/messages";
import { restorePreferences } from "@/lib/preferences";

// What these do when Supabase fails, which the browser tests can't cause.
const fake = vi.hoisted(() => ({
  user: null as null | { id: string; email: string; isAdmin: boolean; onboarded: boolean },
  allow: vi.fn(),
  signIn: vi.fn(),
  profile: { data: null as unknown, error: null as unknown },
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  jar: { set: vi.fn(), delete: vi.fn() },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => fake.jar, headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ getUser: async () => fake.user }));
vi.mock("@/lib/rate-limit", () => ({ allow: fake.allow, isDaily: () => false, clientIp: vi.fn() }));
vi.mock("@/lib/content", () => ({
  getCourse: vi.fn(),
  findUnit: async () => ({ course: { id: "c" }, unit: { id: "c.u1" } }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: fake.rpc, auth: { admin: { deleteUser: fake.deleteUser } } }),
}));
vi.mock("@/lib/env", () => ({ env: () => ({ ALLOWED_EMAIL_DOMAIN: "bcp.org" }) }));
vi.mock("@/lib/supabase/server", () => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => fake.profile };
  const getClaims = async () => ({ data: fake.user && { claims: { sub: fake.user.id } } });
  return {
    userClient: async () => ({
      from: () => query,
      auth: { signOut: vi.fn(), getClaims, signInWithPassword: fake.signIn },
    }),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  fake.allow.mockResolvedValue(true);
  fake.signIn.mockResolvedValue({ error: null });
  fake.user = { id: "someone", email: "new.person@bcp.org", isAdmin: false, onboarded: true };
  fake.profile = { data: null, error: null };
  fake.rpc.mockResolvedValue({ data: null, error: null });
});

describe("deleting an account", () => {
  it("says what is already gone when the last step fails", async () => {
    fake.deleteUser.mockResolvedValue({ error: { message: "down" } });
    expect(await deleteAccount("DELETE", "river-otter-piano-41")).toEqual({
      error:
        "Your groups, feedback, and reports are deleted, but your account is still here. Try again in a minute to finish.",
    });
    expect(fake.rpc).toHaveBeenCalledWith("prepare_account_deletion", { p_user: "someone" });
  });
  it("deletes nothing without the right password", async () => {
    const wrong = { error: "That isn't your password.", field: "password" };
    for (const typed of ["", "é".repeat(37), undefined as unknown as string])
      expect(await deleteAccount("DELETE", typed)).toEqual(wrong);
    expect(fake.signIn).not.toHaveBeenCalled();
    fake.signIn.mockResolvedValue({ error: { status: 400 } });
    expect(await deleteAccount("DELETE", "not-their-password-9")).toEqual(wrong);
    expect(fake.signIn).toHaveBeenCalledWith({
      email: "new.person@bcp.org",
      password: "not-their-password-9",
    });
    // Supabase being down isn't the student's mistake.
    fake.signIn.mockResolvedValue({ error: { status: 503 } });
    expect(await deleteAccount("DELETE", "river-otter-piano-41")).toEqual({ error: NOT_SAVED });
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(fake.deleteUser).not.toHaveBeenCalled();
  });
  it("counts each guess with the ones for changing a password, and only once DELETE is typed", async () => {
    expect(await deleteAccount("delete", "a guess")).toEqual({ error: "Type DELETE to confirm." });
    expect(fake.allow).not.toHaveBeenCalledWith("changePassword", "someone");
    fake.allow.mockImplementation(async (limit: string) => limit !== "changePassword");
    expect(await deleteAccount("DELETE", "river-otter-piano-41")).toEqual({
      error: TOO_MANY_TRIES,
      field: "password",
    });
    expect(fake.signIn).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});

describe("bringing back a student's theme at sign-in", () => {
  it("clears the last student's when the profile can't be read", async () => {
    fake.profile = { data: null, error: { message: "down" } };
    await restorePreferences("someone");
    expect(fake.jar.delete.mock.calls.flat()).toEqual(["motion"]);
    expect(fake.jar.set.mock.calls.map(([name, value]) => [name, value])).toEqual([["theme", "light"]]);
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
