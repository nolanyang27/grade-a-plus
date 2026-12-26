import { describe, expect, it, vi } from "vitest";
import { classAskMail } from "@/lib/request-alert";

const to = "admin@example.com";

describe("classAskMail", () => {
  it("sends nothing until an address is set", () => {
    expect(classAskMail({ name: "AP Chemistry", note: "" }, {})).toBeNull();
    expect(classAskMail({ name: "AP Chemistry", note: "" }, { to: "  " })).toBeNull();
    expect(classAskMail({ name: "AP Chemistry", note: "" }, { to: "not an address" })).toBeNull();
  });

  it("names the class and links to the admin page", () => {
    const mail = classAskMail(
      { name: "AP Chemistry", note: "Mr. B's class" },
      { to: ` ${to} `, site: "https://example.com" },
    );
    expect(mail).toMatchObject({ to, subject: "Class request: AP Chemistry" });
    expect(mail?.text).toContain("Someone asked for a class: AP Chemistry");
    expect(mail?.text).toContain("Their note:\nMr. B's class");
    expect(mail?.text).toContain("https://example.com/admin/requests");
  });

  it("leaves out an empty note and a missing site", () => {
    const mail = classAskMail({ name: "AP Chemistry", note: "" }, { to });
    expect(mail?.text).toBe("Someone asked for a class: AP Chemistry");
  });

  it("is plain text, with no field for HTML", () => {
    const mail = classAskMail({ name: "<b>x</b>", note: "" }, { to });
    expect(mail && "html" in mail).toBe(false);
  });
});

describe("sendClassAskMail", () => {
  it("posts plain text to Resend, and a failure never throws", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "x".repeat(20));
    vi.stubEnv("SUPABASE_SECRET_KEY", "x".repeat(20));
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("REQUEST_EMAIL_TO", to);
    const calls: RequestInit[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      calls.push(init);
      throw new Error("offline");
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendClassAskMail } = await import("@/lib/request-alert");
    await expect(sendClassAskMail({ name: "AP Chemistry", note: "" })).resolves.toBeUndefined();
    expect(JSON.parse(String(calls[0]?.body))).toMatchObject({ to, subject: "Class request: AP Chemistry" });
    expect(quiet).toHaveBeenCalledWith("Class request email failed: no response");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
