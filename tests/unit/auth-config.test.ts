import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

type Email = { enabled: boolean };
type Config = {
  auth: { jwt_expiry: number; enable_refresh_token_rotation: boolean; sessions?: unknown };
  remotes: {
    production: {
      auth: {
        site_url: string;
        additional_redirect_urls: string[];
        email: Email;
        external: { azure: { enabled: boolean; url: string; client_id: string; secret: string } };
      };
    };
  };
};
const file = "supabase/config.jsonc";
const config = ts.parseConfigFileTextToJson(file, readFileSync(file, "utf8")).config as Config;
const live = config.remotes.production.auth;

describe("sign-in settings for the live site", () => {
  it("keeps email codes off", () => {
    expect(live.email.enabled).toBe(false);
    expect(readFileSync(".env.example", "utf8")).toMatch(/^EMAIL_CODE_ENABLED=$/m);
  });
  it("sends Microsoft sign-in to Bellarmine's own tenant", () => {
    expect(live.external.azure.enabled).toBe(true);
    expect(live.external.azure.url).toBe(
      "https://login.microsoftonline.com/b0e91a46-079b-4108-bd1a-e246d5d2f971",
    );
  });
  it("holds no Microsoft keys", () => {
    expect(live.external.azure.client_id).toMatch(/^env\(/);
    expect(live.external.azure.secret).toMatch(/^env\(/);
  });
  it("only returns people to the live address", () => {
    expect(live.additional_redirect_urls).toEqual([`${live.site_url}/auth/callback`]);
  });
  it("never signs a student out on a timer", () => {
    expect(config.auth.enable_refresh_token_rotation).toBe(true);
    expect(config.auth.sessions).toBeUndefined();
  });
});
