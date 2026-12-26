import { expect, it, vi } from "vitest";
import { sendEmailCode } from "@/lib/email-code";

// With no sender address, no sign-up code goes out, instead of one from an address the site doesn't own.
vi.mock("@/lib/env", () => ({
  env: () => ({ RESEND_API_KEY: "test-key", SUPABASE_SECRET_KEY: "s".repeat(20) }),
}));

it("sends nothing without a sender address", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await sendEmailCode("new.person@bcp.org")).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
