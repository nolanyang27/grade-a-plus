import "server-only";
import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  SITE_URL: z.url().optional(),
  ALLOWED_EMAIL_DOMAIN: z.string().default("bcp.org"),
  EMAIL_CODE_ENABLED: z.string().optional(),
});

let cached: z.infer<typeof schema> | undefined;
/** Parsed on first use, so a build never needs real keys. Error messages name the variable, not its value. */
export const env = () => (cached ??= schema.parse(process.env));
export const emailCodeEnabled = () => env().EMAIL_CODE_ENABLED === "true";
