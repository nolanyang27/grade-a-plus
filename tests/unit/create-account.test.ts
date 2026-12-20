import { beforeEach, expect, it, vi } from "vitest";
import { changePassword, createAccount, signIn } from "@/app/actions/sign-in";

// What happens when Supabase fails partway through, which the browser tests can't cause.
const fake = vi.hoisted(() => ({
  createUser: vi.fn(),
  update: vi.fn(),
  signIn: vi.fn(),
  allow: vi.fn(),
  after: vi.fn(),
  mode: "open",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/auth", () => ({ getSession: async () => ({ id: "someone", email: "new.person@bcp.org" }) }));
vi.mock("@/lib/env", () => ({
  env: () => ({ ALLOWED_EMAIL_DOMAIN: "bcp.org" }),
  signUpMode: () => fake.mode,
}));
vi.mock("@/lib/known-device", () => ({ isKnownDevice: async () => false, rememberDevice: fake.after }));
vi.mock("@/lib/preferences", () => ({ restorePreferences: fake.after }));
vi.mock("@/lib/rate-limit", () => ({ allow: fake.allow, allowEmail: fake.allow, clientIp: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({
    auth: { admin: { createUser: fake.createUser } },
    from: () => ({ update: (row: unknown) => ({ eq: async () => fake.update(row) }) }),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  userClient: async () => ({ auth: { signInWithPassword: fake.signIn } }),
}));

const send = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  const typed = {
    email: "new.person@bcp.org",
    nickname: "Night Owl",
    password: "river-otter-piano-41",
    next: "/courses",
  };
  for (const [key, value] of Object.entries({ ...typed, ...fields })) form.set(key, value);
  return createAccount({ email: "" }, form);
};

beforeEach(() => {
  vi.clearAllMocks();
  fake.mode = "open";
  fake.allow.mockResolvedValue(true);
  fake.after.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.createUser.mockResolvedValue({ data: { user: { id: "someone" } }, error: null });
  fake.update.mockResolvedValue({ error: null });
  fake.signIn.mockResolvedValue({ data: { user: { id: "someone" } }, error: null });
});

it("saves the username and finishes setup before signing in", async () => {
  await expect(send({ nickname: " Night Owl " })).rejects.toThrow("redirect /courses");
  expect(fake.update).toHaveBeenCalledWith({ nickname: "Night Owl", onboarded_at: expect.any(String) });
});

it("still signs the student in when the username can't be saved, so setup can ask for it", async () => {
  fake.update.mockResolvedValue({ error: { message: "down" } });
  await expect(send()).rejects.toThrow("redirect /courses");
});

it("checks every field before it makes an account, and never returns the password", async () => {
  for (const [bad, field] of [
    [{ email: "new.person@gmail.com" }, "email"],
    [{ nickname: "Grade A Team" }, "nickname"],
    [{ nickname: "" }, "nickname"],
    [{ password: "short" }, "password"],
  ] as const) {
    const answer = await send(bad);
    expect(answer.field).toBe(field);
    expect(JSON.stringify(answer)).not.toContain("river-otter");
  }
  fake.mode = "closed";
  expect((await send()).error).toBe("Sign-up isn't open yet.");
  expect(fake.createUser).not.toHaveBeenCalled();
});

it("says the account is ready when only signing in fails", async () => {
  fake.signIn.mockResolvedValue({ data: { user: null }, error: { status: 500 } });
  expect((await send()).error).toBe("Your account is ready, but we couldn't sign you in. Try signing in.");
});

const REFUSED = new Error("check_rate_limit: down");
const signingIn = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
};

it("refuses, and keeps what was typed, when the limits can't be checked", async () => {
  fake.allow.mockRejectedValue(REFUSED);
  expect(await send()).toEqual({
    email: "new.person@bcp.org",
    nickname: "Night Owl",
    error: "We couldn't create your account. Try again in a minute.",
  });
  expect(fake.createUser).not.toHaveBeenCalled();
  const form = signingIn({ email: "new.person@bcp.org", password: "river-otter-piano-41" });
  expect(await signIn({ email: "" }, form)).toEqual({
    email: "new.person@bcp.org",
    error: "Sign-in isn't working right now. Try again in a few minutes.",
  });
  expect(await changePassword({}, signingIn({ current: "a", password: "river-otter-piano-41" }))).toEqual({
    error: "That didn't save. Check your connection and try again.",
  });
  expect(fake.signIn).not.toHaveBeenCalled();
});

it("lets a student in when only their theme or the device cookie can't be saved", async () => {
  fake.after.mockRejectedValue(new Error("down"));
  await expect(send()).rejects.toThrow("redirect /courses");
  const form = signingIn({ email: "new.person@bcp.org", password: "river-otter-piano-41" });
  await expect(signIn({ email: "" }, form)).rejects.toThrow("redirect /");
});

it("says the account is ready when something breaks after it was made", async () => {
  fake.signIn.mockRejectedValue(new Error("down"));
  expect((await send()).error).toBe("Your account is ready, but we couldn't sign you in. Try signing in.");
});

it("answers with an error, and goes no further, when what arrives isn't a form", async () => {
  // Anyone can call an action with any arguments, so these are what a script might send.
  const wrong = [undefined, null, "x", 1e308, [], {}, { email: "new.person@bcp.org", next: "/courses" }];
  for (const action of [signIn, createAccount])
    for (const form of wrong)
      expect(await action({ email: "" }, form as unknown as FormData)).toEqual({
        email: "",
        error: "Something in that didn't look right. Refresh and try again.",
      });
  expect(fake.allow).not.toHaveBeenCalled();
  expect(fake.createUser).not.toHaveBeenCalled();
  expect(fake.signIn).not.toHaveBeenCalled();
});
