import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

type Config = {
  auth: {
    minimum_password_length: number;
    jwt_expiry: number;
    enable_refresh_token_rotation: boolean;
    sessions?: unknown;
  };
  remotes: {
    production: {
      auth: {
        site_url: string;
        additional_redirect_urls: string[];
        enable_signup: boolean;
        email: { enabled: boolean; smtp?: unknown };
        external?: unknown;
      };
    };
  };
};
const file = "supabase/config.jsonc";
const config = ts.parseConfigFileTextToJson(file, readFileSync(file, "utf8")).config as Config;
const live = config.remotes.production.auth;

describe("sign-in settings for the live site", () => {
  it("has one way in: an email and a password", () => {
    expect(live.email.enabled).toBe(true);
    expect(live.external).toBeUndefined();
    expect(config.auth.minimum_password_length).toBe(10);
  });
  it("lets only our own server create accounts", () => {
    expect(live.enable_signup).toBe(false);
  });
  it("only returns people to the live address", () => {
    expect(live.additional_redirect_urls).toEqual([`${live.site_url}/auth/callback`]);
  });
  it("never signs a student out on a timer", () => {
    expect(config.auth.enable_refresh_token_rotation).toBe(true);
    expect(config.auth.sessions).toBeUndefined();
  });
});
