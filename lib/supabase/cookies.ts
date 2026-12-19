import type { CookieOptionsWithName } from "@supabase/ssr";

// The browser never talks to Supabase, so scripts never need to see these cookies.
export const cookieOptions: CookieOptionsWithName = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" && !process.env.SITE_URL?.startsWith("http://localhost"),
  maxAge: 400 * 24 * 60 * 60,
};
