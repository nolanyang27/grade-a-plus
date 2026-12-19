import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAllowedEmail } from "@/lib/safe-next";
import { cookieOptions } from "@/lib/supabase/cookies";

const PUBLIC = new Set([
  "/",
  "/sign-in",
  "/auth/microsoft",
  "/auth/callback",
  "/privacy",
  "/terms",
  "/about",
  "/community-guidelines",
]);

function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    // Style attributes only (widths of progress bars). Style tags and sheets still need the nonce.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Runs before every page: refreshes the session so a returning student is never asked to sign in again, sends
 * signed-out visitors to sign-in, and sets the CSP. Pages and actions still check the user themselves.
 */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const pass = () => {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set("x-path", request.nextUrl.pathname);
    headers.set("x-address", request.nextUrl.pathname + request.nextUrl.search);
    headers.set("content-security-policy", csp);
    return NextResponse.next({ request: { headers } });
  };

  let response = pass();
  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, extra) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = pass();
        for (const { name, value, options } of list)
          response.cookies.set(name, value, { ...options, ...cookieOptions, maxAge: options.maxAge });
        for (const [key, value] of Object.entries(extra ?? {})) response.headers.set(key, value);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = isAllowedEmail(data?.claims.email, process.env.ALLOWED_EMAIL_DOMAIN ?? "bcp.org");

  const { pathname, search } = request.nextUrl;
  // A redirect would reach the browser as a failed save. Every action checks the session itself, so let it answer
  // "you're signed out". Anything that only claims to be an action still meets the page's own check.
  const isAction =
    request.method === "POST" && request.headers.has("next-action") && !pathname.startsWith("/api/");
  // Clearing the ended session's cookies here would make Next redraw the page, which leaves for sign-in and loses
  // what the student typed. The action doesn't get them, and the next page they open clears them.
  if (!signedIn && isAction) response = pass();
  if (!signedIn && !PUBLIC.has(pathname) && !isAction) {
    if (pathname.startsWith("/api/")) response = NextResponse.json({ error: "signed_out" }, { status: 401 });
    else {
      const url = new URL("/sign-in", request.url);
      url.searchParams.set("next", pathname + search);
      const redirect = NextResponse.redirect(url);
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      response = redirect;
    }
  }
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|_vercel|favicon.ico|icon.svg|robots.txt|content/).*)"],
};
