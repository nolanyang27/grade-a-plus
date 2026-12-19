import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { env } from "@/lib/env";
import { cookieOptions } from "./cookies";

/** Acts as the signed-in student. Row-level security applies. */
export const userClient = cache(async () => {
  const jar = await cookies();
  return createServerClient(env().SUPABASE_URL, env().SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, { ...options, ...cookieOptions, maxAge: options.maxAge });
        } catch {
          // Pages can't set cookies. proxy.ts has already refreshed the session for this request.
        }
      },
    },
  });
});
