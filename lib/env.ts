import "server-only";
import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  SITE_URL: z.url().optional(),
  ALLOWED_EMAIL_DOMAIN: z.string().default("bcp.org"),
  SIGN_UP: z.string().optional(),
  JOIN_CODE: z.string().optional(),
  // Both set means each class request is emailed to that address. Either missing means no email.
  RESEND_API_KEY: z.string().optional(),
  REQUEST_EMAIL_TO: z.string().optional(),
  // "on" means new accounts need a code sent to their email. EMAIL_CODE_TEST lists addresses to try it on first.
  EMAIL_CODE: z.string().optional(),
  EMAIL_CODE_TEST: z.string().optional(),
  // Must be on a domain verified in Resend. Missing means no sign-up code can be sent.
  EMAIL_FROM: z.string().optional(),
});

let cached: z.infer<typeof schema> | undefined;
/** Parsed on first use, so a build never needs real keys. Error messages name the variable, not its value. */
export const env = () => (cached ??= schema.parse(process.env));
/** Who can create an account. Anything that isn't set up right means nobody. A code under 8 characters can be guessed. */
export function signUpMode(): "code" | "open" | "closed" {
  const { SIGN_UP, JOIN_CODE = "" } = env();
  if (SIGN_UP === "open") return "open";
  return SIGN_UP === "code" && JOIN_CODE.trim().length >= 8 ? "code" : "closed";
}
