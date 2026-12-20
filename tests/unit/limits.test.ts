import { beforeEach, expect, it, vi } from "vitest";
import { startQuiz } from "@/app/actions/practice";
import { GET } from "@/app/api/export/route";
import { DAY_LIMIT, SLOW_DOWN } from "@/lib/messages";

// Which limit answers, and what it says. The limits themselves are proven by scripts/test-spam.ts.
const fake = vi.hoisted(() => ({ user: null as null | object, full: "", asked: [] as string[] }));
vi.mock("@/lib/auth", () => ({ getUser: async () => fake.user }));
vi.mock("@/lib/rate-limit", () => ({
  isDaily: () => false,
  allow: async (limit: string) => {
    fake.asked.push(limit);
    return limit !== fake.full;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  userClient: async () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: "someone" } } }) } }),
}));
// Nothing here may reach the database.
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => {
    throw new Error("reached the database");
  },
  rpc: vi.fn(),
}));

beforeEach(() => {
  fake.user = { id: "someone", email: "new.person@bcp.org", isAdmin: false, onboarded: true };
  fake.full = "";
  fake.asked = [];
});

const start = () => startQuiz({ kind: "topic_quiz", topic: "nothing" });

it("limits quiz starts by the minute, then by the day", async () => {
  fake.full = "quizStart";
  expect(await start()).toEqual({ error: SLOW_DOWN });
  expect(fake.asked, "going too fast doesn't use up the day").not.toContain("quizDay");
  fake.full = "quizDay";
  expect(await start()).toEqual({ error: DAY_LIMIT });
});

it("tells too many downloads apart from being signed out", async () => {
  const answer = async () => {
    const response = await GET();
    return [response.status, await response.json()];
  };
  fake.full = "export";
  expect(await answer()).toEqual([429, { error: "Too many downloads. Try again in an hour." }]);
  fake.full = "any";
  expect(await answer()).toEqual([429, { error: SLOW_DOWN }]);
  fake.user = null;
  expect(await answer()).toEqual([401, { error: "signed_out" }]);
});
