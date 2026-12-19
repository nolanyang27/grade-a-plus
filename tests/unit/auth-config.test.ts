import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

type Config = {
  auth: {
    email: { template: Record<string, { content_path: string }> };
    jwt_expiry: number;
    enable_refresh_token_rotation: boolean;
    sessions?: unknown;
  };
  remotes: {
    production: {
      auth: {
        site_url: string;
        additional_redirect_urls: string[];
        email: { enabled: boolean; smtp: Record<string, unknown> };
        external?: unknown;
      };
    };
  };
};
const file = "supabase/config.jsonc";
const config = ts.parseConfigFileTextToJson(file, readFileSync(file, "utf8")).config as Config;
const live = config.remotes.production.auth;

describe("sign-in settings for the live site", () => {
  it("holds no sending account, and leaves codes off until the site is told otherwise", () => {
    for (const name of ["user", "pass", "admin_email"]) expect(live.email.smtp[name], name).toMatch(/^env\(/);
    expect(readFileSync(".env.example", "utf8")).toMatch(/^EMAIL_CODE_ENABLED=$/m);
  });
  it("has one way in: a code sent to a school email", () => {
    expect(live.email.enabled).toBe(true);
    expect(live.external).toBeUndefined();
  });
  it("sends a code, never a link, to new and returning students", () => {
    for (const { content_path } of Object.values(config.auth.email.template)) {
      const body = readFileSync(content_path, "utf8");
      expect(body).toContain("{{ .Token }}");
      expect(body).not.toMatch(/ConfirmationURL|href|https?:/);
    }
    expect(Object.keys(config.auth.email.template).sort()).toEqual(["confirmation", "magic_link"]);
  });
  it("only returns people to the live address", () => {
    expect(live.additional_redirect_urls).toEqual([`${live.site_url}/auth/callback`]);
  });
  it("never signs a student out on a timer", () => {
    expect(config.auth.enable_refresh_token_rotation).toBe(true);
    expect(config.auth.sessions).toBeUndefined();
  });
});
