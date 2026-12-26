import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { movingTo } from "@/lib/move";
import { isAllowedEmail } from "@/lib/safe-next";
import { cookieOptions } from "@/lib/supabase/cookies";
import { isTemporary } from "@/lib/supabase/session";

const PUBLIC = new Set([
  "/",
  "/sign-in",
  "/move/finish",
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

type SessionCookie = { name: string; value: string; options: CookieOptions };
const LONGEST_WAIT = 8000;
const pause = (ms: number) => new Promise<null>((done) => setTimeout(() => done(null), ms));

/**
 * Who this is, and the cookies to send back. Only a clear "no" from Supabase clears a session. When Supabase is busy or
 * down it tries a few times, then answers `unknown` and leaves the student's session alone.
 */
async function readSession(request: NextRequest) {
  const jar = new Map(request.cookies.getAll().map((c) => [c.name, c.value]));
  const cookies: SessionCookie[] = [];
  const deadline = pause(LONGEST_WAIT);
  for (let tries = 1; ; tries++) {
    const changes: SessionCookie[] = [];
    const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      cookieOptions,
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (list) => void changes.push(...list),
      },
    });
    const answer = await Promise.race([supabase.auth.getClaims(), deadline]);
    const unknown = !answer || isTemporary(answer.error);
    // Supabase's library drops the session on any error that isn't a 5xx, such as "too many requests".
    if (!unknown || changes.some((c) => c.value)) {
      cookies.push(...changes);
      for (const { name, value } of changes) {
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
    }
    if (!unknown) return { claims: answer.data?.claims, cookies, unknown };
    if (!answer || tries === 3) return { claims: undefined, cookies, unknown };
    await pause(250 * tries);
  }
}

/**
 * Runs before every page: refreshes the session so a returning student is never asked to sign in again, sends
 * signed-out visitors to sign-in, and sets the CSP. Pages and actions still check the user themselves.
 */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  const headers = () => {
    const all = new Headers(request.headers);
    all.set("x-nonce", nonce);
    all.set("x-path", request.nextUrl.pathname);
    all.set("x-address", request.nextUrl.pathname + request.nextUrl.search);
    all.set("content-security-policy", csp);
    return all;
  };

  const { claims, cookies, unknown } = await readSession(request);
  for (const { name, value } of cookies) request.cookies.set(name, value);
  const withCookies = (to: NextResponse) => {
    for (const { name, value, options } of cookies)
      to.cookies.set(name, value, { ...options, ...cookieOptions, maxAge: options.maxAge });
    // Never let a shared cache keep an answer that carries a session.
    if (cookies.length)
      to.headers.set("cache-control", "private, no-cache, no-store, must-revalidate, max-age=0");
    to.headers.set("content-security-policy", csp);
    return to;
  };
  const signedIn = isAllowedEmail(claims?.email, process.env.ALLOWED_EMAIL_DOMAIN ?? "bcp.org");

  const { pathname, search } = request.nextUrl;
  // A redirect would reach the browser as a failed save. Every action checks the session itself, so let it answer
  // "you're signed out". Anything that only claims to be an action still meets the page's own check.
  const isAction =
    request.method === "POST" && request.headers.has("next-action") && !pathname.startsWith("/api/");
  if (unknown) {
    if (isAction || pathname.startsWith("/api/")) return withCookies(new NextResponse(null, { status: 503 }));
    // The address in the browser stays the same, so refreshing tries again.
    const url = new URL("/unavailable", request.url);
    return withCookies(NextResponse.rewrite(url, { status: 503, request: { headers: headers() } }));
  }
  // At an old address, opening a page goes to the new one. Saves, API calls, and in-page navigation still work here, so
  // nobody loses what they were doing, and the next page they open moves them. A signed-in student goes by /move/start,
  // which signs them in there.
  const site = movingTo(request.headers.get("host") ?? request.nextUrl.host);
  const opensPage = (request.method === "GET" || request.method === "HEAD") && !request.headers.has("rsc");
  if (site && opensPage && !isAction && !pathname.startsWith("/api/")) {
    if (signedIn)
      return withCookies(
        NextResponse.rewrite(new URL("/move/start", request.url), { request: { headers: headers() } }),
      );
    // Temporary, so browsers don't remember it and the site can move again without a redirect loop.
    return withCookies(NextResponse.redirect(new URL(pathname + search, site), 307));
  }
  // Clearing the ended session's cookies here would make Next redraw the page, which leaves for sign-in and loses
  // what the student typed. The action doesn't get them, and the next page they open clears them.
  if (!signedIn && isAction) cookies.length = 0;
  if (!signedIn && !PUBLIC.has(pathname) && !isAction) {
    if (pathname.startsWith("/api/"))
      return withCookies(NextResponse.json({ error: "signed_out" }, { status: 401 }));
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname + search);
    return withCookies(NextResponse.redirect(url));
  }
  return withCookies(NextResponse.next({ request: { headers: headers() } }));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|_vercel|favicon.ico|icon.svg|apple-icon|opengraph-image|robots.txt|content/).*)",
  ],
};
